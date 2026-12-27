// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import type { AskModel, AskRequest, ModelAnswer } from './ask';
import { MAX_WITHIN } from './ask';
import { NO_VALUE, type Gateway, type ListAttribute, type Principal } from './gateway';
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
  it('finds states, coded properties and to-one links, in the ontology\'s order, from the objects alone', () => {
    const gateway = withSeed();
    const patients = gateway.describeList(ben, listOf(gateway, ben, 'Patient'));
    expect(labels(named(patients, 'Enrollment'))).toEqual(['screened', 'consented', 'randomized']);
    expect(labels(named(patients, 'Site'))).toHaveLength(3);
    const cases = gateway.describeList(chloe, listOf(gateway, chloe, 'Safety Case'));
    expect(labels(named(cases, 'Reaction'))).toContain('headache');
    // Those without a value can be found too.
    const seriousness = named(cases, 'Seriousness')!;
    expect(seriousness.values.at(-1)).toEqual({ value: NO_VALUE, label: 'None' });
    expect(Object.values(seriousness.held).filter((h) => h.includes(NO_VALUE))).toHaveLength(3);
  });

  it('offers the type when a list holds several, and only attributes the objects differ in and share', () => {
    const gateway = withSeed();
    const events = listOf(gateway, ben, 'Adverse Event');
    const mixed = gateway.describeList(ben, [...events, ...listOf(gateway, ben, 'Data Query')]);
    expect(labels(named(mixed, 'Type'))).toEqual(['Adverse Events', 'Data Queries']);
    const only = gateway.describeList(ben, events);
    expect(named(only, 'Type')).toBeUndefined();
    for (const a of only) {
      const counts = a.values.map((v) => Object.values(a.held).filter((h) => h.includes(v.value)).length);
      expect(counts.length).toBeGreaterThan(1);
      expect(Math.max(...counts)).toBeGreaterThan(1);
    }
    expect(gateway.describeList(ben, events.slice(0, 1))).toEqual([]);
  });

  it('shows nothing hidden from the principal, and refuses a list with an object they may not read', () => {
    const gateway = withSeed();
    const events = listOf(gateway, ben, 'Adverse Event');
    expect(() => gateway.describeList(ada, events)).toThrow(/may not read/);
    for (const o of listOf(gateway, ben, 'Patient').slice(0, 3)) {
      const readable = new Set(Object.keys(gateway.read(ben, o).properties));
      for (const a of gateway.describeList(ben, listOf(gateway, ben, 'Patient'))) {
        if (a.key.startsWith('property:') && a.held[o]?.some((v) => v !== NO_VALUE)) expect(readable.has(a.label.toLowerCase()) || readable.has(a.label)).toBe(true);
      }
    }
    expect(() => gateway.describeList(ben, Array.from({ length: MAX_WITHIN + 1 }, (_, i) => `X-${i}`))).toThrow(/up to 500/);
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
      expect(await post('/list-attributes', { objects: events })).toEqual(gateway.describeList(ben, events));
      expect((await post('/ask', { question: 'rash', within: events })).search.results).toHaveLength(1);
    } finally {
      server.close();
    }
  });
});
