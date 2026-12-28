// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { STUDIO } from '@pablo/template-studio';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import type { AskModel, AskRequest, ModelAnswer } from './ask';
import { NO_VALUE, type Gateway, type ListAttribute, type ListSummary, type Principal } from './gateway';
import { MAX_LISTED } from './lists';
import { withTemplate } from './node';
import { createGatewayServer } from './http';

// Lists (platform spec 5.2): narrowing one by the attributes its objects have, and asking within one.
vi.setConfig({ testTimeout: 30_000 });

const as = (person: string): Principal => ({ person: `${NS.d}${person}` });
const ben = as('person-ben');
const chloe = as('person-chloe');
const ada = as('person-ada');

const listOf = (gateway: Gateway, who: Principal, label: string) => {
  const type = gateway.navigation(who).flatMap((d) => d.types).find((t) => t.label === label)!.type;
  return gateway.find(who, type).map((o) => o.iri);
};
const named = (attributes: ListAttribute[], label: string) => attributes.find((a) => a.label === label);
const labels = (a: ListAttribute | undefined) => a?.values.map((v) => v.label);

/** A model that gives one answer, and keeps what it was asked. */
class Answers implements AskModel {
  readonly model = 'scripted-model';
  requests: AskRequest[] = [];
  constructor(private readonly given: Omit<ModelAnswer, 'model'>) {}
  answer(request: AskRequest): Promise<ModelAnswer> {
    this.requests.push(request);
    return Promise.resolve({ ...this.given, model: this.model });
  }
}

describe('Describe a list', () => {
  it('finds states, coded properties and to-one links, in the ontology\'s order, from the objects alone', async () => {
    const gateway = withSeed();
    const patients = await gateway.describeList(ben, listOf(gateway, ben, 'Patient'));
    expect(labels(named(patients, 'Enrollment'))).toEqual(['screened', 'consented', 'randomized']);
    expect(labels(named(patients, 'Site'))).toHaveLength(3);
    const cases = await gateway.describeList(chloe, listOf(gateway, chloe, 'Safety Case'));
    expect(labels(named(cases, 'Reaction'))).toContain('headache');
    // Those without a value can be found too.
    const seriousness = named(cases, 'Seriousness')!;
    expect(seriousness.values.at(-1)).toEqual({ value: NO_VALUE, label: 'None' });
    expect(Object.values(seriousness.held).filter((h) => h.includes(NO_VALUE))).toHaveLength(3);
  });

  it('offers the type when a list holds several, and only attributes the objects differ in and share', async () => {
    const gateway = withSeed();
    const events = listOf(gateway, ben, 'Adverse Event');
    const mixed = await gateway.describeList(ben, [...events, ...listOf(gateway, ben, 'Data Query')]);
    expect(labels(named(mixed, 'Type'))).toEqual(['Adverse Events', 'Data Queries']);
    const only = await gateway.describeList(ben, events);
    expect(named(only, 'Type')).toBeUndefined();
    // What needs attention is worth finding even when only one does.
    for (const a of only.filter((a) => a.key !== 'attention')) {
      const counts = a.values.map((v) => Object.values(a.held).filter((h) => h.includes(v.value)).length);
      expect(counts.length).toBeGreaterThan(1);
      expect(Math.max(...counts)).toBeGreaterThan(1);
    }
    
  });

  it('shows nothing hidden from the principal, and refuses a list with an object they may not read', async () => {
    const gateway = withSeed();
    const events = listOf(gateway, ben, 'Adverse Event');
    await expect(gateway.describeList(ada, events)).rejects.toThrow(/may not read/);
    for (const o of listOf(gateway, ben, 'Patient').slice(0, 3)) {
      const readable = new Set(Object.keys(gateway.read(ben, o).properties));
      for (const a of await gateway.describeList(ben, listOf(gateway, ben, 'Patient'))) {
        if (a.key.startsWith('property:') && a.held[o]?.some((v) => v !== NO_VALUE)) expect(readable.has(a.label.toLowerCase()) || readable.has(a.label)).toBe(true);
      }
    }
    await expect(gateway.describeList(ben, Array.from({ length: MAX_LISTED + 1 }, (_, i) => `X-${i}`))).rejects.toThrow(/up to 5000/);
  });

  it('leaves no list without something to filter by, in either world, whoever is looking', async () => {
    const bare: string[] = [];
    const looked = new Set<string>();
    for (const gateway of [withSeed(), withTemplate(STUDIO)]) {
      for (const { person } of gateway.people()) {
        const me = { person };
        // Someone whose only holding has ended, or was only proposed, sees no world at all.
        if (!gateway.people().find((p) => p.person === person)!.roles.length) continue;
        for (const t of gateway.navigation(me).flatMap((n) => n.types)) {
          const found = gateway.find(me, t.type).map((o) => o.iri);
          // The same list seen by another person is looked at once.
          const list = `${t.type} ${found.join(' ')}`;
          if (!found.length || looked.has(list)) continue;
          looked.add(list);
          const attributes = await gateway.describeList(me, found);
          if (!attributes.length || attributes.some((a) => !a.values.length)) bare.push(`${person} ${t.label}`);
          // One object alone has a filter too.
          if (!(await gateway.describeList(me, found.slice(0, 1))).length) bare.push(`${person} one ${t.label}`);
        }
      }
    }
    expect(looked.size).toBeGreaterThan(40);
    expect(bare).toEqual([]);
  }, 180_000);

  it('goes wider only when the usual attributes do not tell the objects apart', async () => {
    const gateway = withSeed();
    const noor = as('person-noor');
    const relationships = await gateway.describeList(noor, listOf(gateway, noor, 'Relationship'));
    expect(labels(named(relationships, 'Set only by methods'))).toEqual(['yes', 'None']);
    const sets = await gateway.describeList(noor, listOf(gateway, noor, 'Value Set'));
    expect(sets.map((a) => a.label)).toEqual(['Title starts with']);
    const queries = await gateway.describeList(ben, listOf(gateway, ben, 'Data Query'));
    expect(queries.map((a) => a.label)).toEqual(['Status']);
  });

  it('finds what is overdue or urgent, and never by a deadline once nothing is left to do', async () => {
    const gateway = withSeed();
    const visits = listOf(gateway, ben, 'Visit');
    const attention = named(await gateway.describeList(ben, visits), 'Attention')!;
    const overdue = visits.filter((v) => attention.held[v].includes('overdue'));
    expect(overdue.length).toBeGreaterThan(0);
    for (const v of overdue) expect(gateway.read(ben, v).state.Status).toBe('scheduled');
    expect(visits.some((v) => gateway.read(ben, v).state.Status === 'completed' && attention.held[v].includes(NO_VALUE))).toBe(true);
  });
});

describe('Summarize a list', () => {
  const parts = (s: ListSummary | null, label: string) => Object.fromEntries(s?.statistics.find((x) => x.label === label)?.parts?.map((p) => [p.label, p.count]) ?? []);

  it('says how a list stands, what needs attention and what tells its objects apart, in that order, at most four', async () => {
    const gateway = withSeed();
    const cases = listOf(gateway, chloe, 'Safety Case');
    const summary = (await gateway.summarizeList(chloe, cases))!;
    expect(summary.of).toBe(cases.length);
    expect(summary.count).toBe(cases.length);
    expect(summary.statistics.map((s) => s.kind)).toEqual(['lifecycle', 'attention', 'spread', 'spread']);
    expect(Object.values(parts(summary, 'Workflow')).reduce((a, b) => a + b, 0)).toBe(cases.length);
    // Every part is a value Filter has, so choosing it narrows the list the same way.
    const attributes = await gateway.describeList(chloe, cases);
    for (const s of summary.statistics) for (const p of s.parts ?? []) expect(attributes.find((a) => a.key === s.key)!.values.map((v) => v.value)).toContain(p.value);
  });

  it('follows what is shown, keeping every part, at zero when none is left', async () => {
    const gateway = withSeed();
    const queries = listOf(gateway, ben, 'Data Query');
    const open = queries.filter((q) => gateway.read(ben, q).state.Status === 'open');
    const summary = (await gateway.summarizeList(ben, queries, open))!;
    expect([summary.count, summary.of]).toEqual([open.length, queries.length]);
    expect(parts(summary, 'Status')).toEqual({ open: open.length, answered: 0, closed: 0 });
  });

  it('gives the lowest, middle and highest of a number most of them have', async () => {
    const gateway = withSeed();
    const protocols = listOf(gateway, ben, 'Protocol');
    const summary = (await gateway.summarizeList(ben, protocols))!;
    expect(summary.statistics.find((s) => s.kind === 'amount')).toMatchObject({ label: 'Planned enrollment', amount: { count: 6, lowest: 180, middle: 440, highest: 700 } });
    // None shown: there is no lowest to give.
    expect((await gateway.summarizeList(ben, protocols, []))!.statistics.find((s) => s.kind === 'amount')!.amount).toEqual({ count: 0 });
  });

  it('has none for a short list or one of several types, and refuses what the person may not read', async () => {
    const gateway = withSeed();
    const cases = listOf(gateway, chloe, 'Safety Case');
    expect(await gateway.summarizeList(chloe, cases.slice(0, 4))).toBeNull();
    expect(await gateway.summarizeList(ben, [...listOf(gateway, ben, 'Data Query'), ...listOf(gateway, ben, 'Protocol')])).toBeNull();
    await expect(gateway.summarizeList(ada, listOf(gateway, ben, 'Adverse Event'))).rejects.toThrow(/may not read/);
  });

  it('never tells objects apart by what the person may not see', async () => {
    const gateway = withSeed();
    const patients = listOf(gateway, ben, 'Patient');
    const readable = new Set(patients.flatMap((p) => Object.keys(gateway.read(ben, p).properties)));
    for (const a of await gateway.describeList(ben, patients)) if (a.key.startsWith('property:')) expect([...readable].map((r) => r.toLowerCase())).toContain(a.label.toLowerCase());
    for (const s of (await gateway.summarizeList(ben, patients))!.statistics) expect(s.label).not.toMatch(/assigned arm/i);
  });
});

describe('Ask within a list', () => {
  it('answers a short term from the ontology at once, without the model, and never outside the list', async () => {
    const model = new Answers({ status: 'answered', text: 'x', cited: [] });
    const gateway = withSeed([], { askModel: model });
    const events = listOf(gateway, ben, 'Adverse Event');
    const all = await gateway.ask(ben, 'serious', [], [], events);
    expect(all.search!.results.map((r) => r.object.identifier).sort()).toEqual(['AE-003', 'AE-005']);
    const fewer = await gateway.ask(ben, 'serious', [], [], events.filter((o) => !o.endsWith('AE-005')));
    expect(fewer.search!.results.map((r) => r.object.identifier)).toEqual(['AE-003']);
    // An identifier outside the list finds the listed objects linked to it.
    expect((await gateway.ask(ben, 'PT-03', [], [], events)).search!.results.map((r) => r.object.identifier)).toEqual(['AE-003']);
    expect(model.requests).toHaveLength(0);
  });

  it('gives the model the list for anything longer, or a term that finds nothing, and keeps only what is in it', async () => {
    const model = new Answers({ status: 'answered', text: 'AE-003 came from Lakeside.', cited: ['AE-003', 'PT-03', 'SC-004'] });
    const gateway = withSeed([], { askModel: model });
    const events = listOf(gateway, ben, 'Adverse Event');
    const result = await gateway.ask(ben, 'the ones that needed a hospital stay', [], [], events);
    expect(result.answer!.cited.map((c) => c.identifier)).toEqual(['AE-003']);
    expect(model.requests[0].within).toHaveLength(events.length);
    expect(JSON.parse(model.requests[0].within![0])).toMatchObject({ identifier: 'AE-001', type: 'Adverse Event' });
    await gateway.ask(ben, 'zebra', [], [], events);
    expect(model.requests).toHaveLength(2);
  });

  it('without a model searches the list and says so, reading past filler words, and refuses a list that may not be read', async () => {
    const gateway = withSeed();
    const events = listOf(gateway, ben, 'Adverse Event');
    const result = await gateway.ask(ben, 'show me the ones that are serious', [], [], events);
    expect(result.search!.results.map((r) => r.object.identifier).sort()).toEqual(['AE-003', 'AE-005']);
    expect(result.searched).toBe('No model is connected to answer questions, so the question was searched.');
    await expect(gateway.ask(ada, 'serious', [], [], events)).rejects.toMatchObject({ status: 403 });
  });

  it('both are answered over HTTP', async () => {
    const gateway = withSeed();
    const events = listOf(gateway, ben, 'Adverse Event');
    const server = createGatewayServer(gateway, { developmentMode: true });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const post = async (path: string, body: unknown) =>
      (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api${path}`, { method: 'POST', headers: { 'x-pablo-person': ben.person, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
    try {
      expect(await post('/list-attributes', { objects: events })).toEqual(await gateway.describeList(ben, events));
      expect(await post('/list-summary', { objects: events })).toEqual(await gateway.summarizeList(ben, events));
      expect((await post('/ask', { question: 'rash', within: events })).search.results).toHaveLength(1);
    } finally {
      server.close();
    }
  });
});
