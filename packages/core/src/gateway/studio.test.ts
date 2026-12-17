// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { STUDIO } from '@tapestry/template-studio';
import { NS, select } from '../ontology/ontology';
import type { AskingModel, AskingReply, AskingRequest } from './asking';
import { GatewayError, type Gateway } from './gateway';
import { checkWorldDescription, withTemplate } from './node';
import { claimsDescription } from '../test/claimsDescription';

// The Studio (spec/domain-studio.md) as the platform builds it from its ontology and seed: a project created with its world
// model, the world model shaped by talking it through with the modeling skill, its versions, and accepting it. The model is
// scripted; the Claude adapter's tests are in adapters/anthropic.
vi.setConfig({ testTimeout: 30_000 });

const S = 'https://w3id.org/lsh-platform/studio#';
const ST = 'https://w3id.org/lsh-platform/studio/term#';
const ava = { person: `${NS.d}person-ava-lindqvist` };
const SHAPE = `${S}ShapeWorldModel`;
const ACCEPT = `${S}AcceptWorldModel`;

class ScriptedModel implements AskingModel {
  readonly model = 'test-asker';
  readonly requests: AskingRequest[] = [];
  constructor(private readonly steps: AskingReply[]) {}
  async next(request: AskingRequest): Promise<AskingReply> {
    this.requests.push(structuredClone(request));
    const step = this.steps.shift();
    if (!step) throw new Error('The script has no more steps');
    return step;
  }
}
const q = (question: string): AskingReply => ({ question, why: 'So the world is described in your words.', model: 'test-asker-2026' });
const propose = (description: unknown, quotes: string[] = []): AskingReply => ({
  values: [{ name: 'description', value: JSON.stringify(description), quotes }],
  reasoning: 'From what you said.',
  model: 'test-asker-2026',
});

const open = (model?: AskingModel) => withTemplate(STUDIO, [], { checkWorld: checkWorldDescription, ...(model ? { askingModel: model } : {}) });
const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
const one = (g: Gateway, query: string) => select(storeOf(g), query);
const iriOf = (g: Gateway, identifier: string) => one(g, `SELECT ?o WHERE { ?o p:identifier "${identifier}" }`)[0].o;
const stateOf = (g: Gateway, identifier: string, dimension: string) =>
  one(g, `SELECT ?v WHERE { ?o p:identifier "${identifier}" ; <${S}${dimension}> ?v }`).map((r) => r.v);
const versionsOf = (g: Gateway, worldModel: string) =>
  one(g, `SELECT ?id ?status WHERE { ?v <${S}versionOf> <${worldModel}> ; p:identifier ?id ; <${S}versionStatus> ?status } ORDER BY ?id`).map((r) => [r.id, r.status]);

async function rejected(promise: Promise<unknown>): Promise<GatewayError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('Expected the gateway to refuse');
}

async function newProject(g: Gateway) {
  const result = await g.create(ava, `${S}Project`, { projectName: 'Claims', projectAbout: 'An insurance claims operation.' });
  const project = result.created[0];
  const worldModel = one(g, `SELECT ?m WHERE { ?m <${S}worldModelOf> <${project}> }`)[0].m;
  return { result, project, worldModel };
}

describe('the Studio’s ontology', () => {
  const g = open();
  const q = (query: string) => one(g, query);
  const studio = `FILTER(STRSTARTS(STR(?t), "https://w3id.org/lsh-platform/studio"))`;

  it('uses no blank nodes, except RDF lists, and versions every ontology', () => {
    expect(q(`SELECT DISTINCT ?s WHERE { ?s ?p ?o FILTER(isBlank(?s)) FILTER NOT EXISTS { ?s rdf:first ?f } }`)).toEqual([]);
    expect(q(`SELECT ?t WHERE { ?t a owl:Ontology ${studio} FILTER NOT EXISTS { ?t owl:versionInfo ?v } }`)).toEqual([]);
  });

  it('labels and describes every type, relationship, state dimension, method and role', () => {
    const terms = q(`SELECT ?t WHERE { VALUES ?kind { p:ObjectType p:Relationship p:StateDimension p:Method p:Role } ?t a ?kind ${studio} }`);
    expect(terms.length).toBe(10);
    expect(q(`SELECT ?t WHERE { VALUES ?kind { p:ObjectType p:Relationship p:StateDimension p:Method p:Role } ?t a ?kind ${studio}
      FILTER NOT EXISTS { ?t rdfs:label ?l ; rdfs:comment ?c } }`)).toEqual([]);
  });

  it('gives every type a node shape and constrains each state dimension to exactly its scheme', () => {
    expect(q(`SELECT ?t WHERE { ?t a p:ObjectType ${studio} FILTER NOT EXISTS { ?shape sh:targetClass ?t } }`)).toEqual([]);
    for (const { t, type, scheme } of q(`SELECT ?t ?type ?scheme WHERE { ?t a p:StateDimension ; p:dimensionOf ?type ; p:valuesFrom ?scheme ${studio} }`)) {
      const inScheme = q(`SELECT ?c WHERE { ?c skos:inScheme <${scheme}> }`).map((r) => r.c).sort();
      const allowed = q(`SELECT ?c WHERE { ?shape sh:targetClass <${type}> ; sh:property ?ps . ?ps sh:path <${t}> ; sh:in/rdf:rest*/rdf:first ?c }`).map((r) => r.c).sort();
      expect(allowed, t).toEqual(inScheme);
    }
  });

  it('declares what the modeling skill reads along a relationship to the world model, in a state of the version', () => {
    expect(q(`SELECT ?rel ?state WHERE { <${S}ModelingSkill> p:reads ?r . ?r p:alongInverse ?rel ; p:inState ?state }`)).toEqual([
      { rel: `${S}versionOf`, state: `${ST}VersionStatus-current` },
    ]);
  });
});

describe('the Studio', () => {
  it('loads from its template: Ava holds Modeler, and there are no projects yet', () => {
    const g = open();
    expect(one(g, `SELECT ?r WHERE { ?h p:holder <${ava.person}> ; p:holds ?r }`).map((r) => r.r)).toEqual([`${S}Modeler`]);
    expect(one(g, `SELECT ?p WHERE { ?p a <${S}Project> }`)).toEqual([]);
  });

  it('creating a project creates its world model in the same commit, not yet described', async () => {
    const g = open();
    const { result, project, worldModel } = await newProject(g);
    expect(result.created).toEqual([project, worldModel]);
    expect(g.read(ava, project).title).toBe('Claims');
    const wm = g.read(ava, worldModel);
    expect(wm.identifier).toBe('WM-1');
    expect(wm.title).toBe('World model of Claims');
    expect(stateOf(g, 'WM-1', 'worldModelStatus')).toEqual([`${ST}WorldModelStatus-notYetDescribed`]);
  });

  it('world models and their versions are made only through methods', async () => {
    const g = open();
    await newProject(g);
    await expect(g.create(ava, `${S}WorldModel`, {})).rejects.toBeInstanceOf(GatewayError);
    await expect(g.create(ava, `${S}WorldModelVersion`, {})).rejects.toBeInstanceOf(GatewayError);
  });

  it('Shape the world model is talked through with the modeling skill, and accepting its proposal adds a current version', async () => {
    const description = claimsDescription();
    const model = new ScriptedModel([q('What does your team keep track of?'), propose(description, ['claims, policies and adjusters'])]);
    const g = open(model);
    const { worldModel } = await newProject(g);

    expect((await g.compose(ava, 'WM-1', SHAPE)).archetype.label).toBe('Talk it through');
    const c = await g.talk(ava, 'WM-1', SHAPE);
    expect(c).toMatchObject({ skillLabel: 'Modeling', methodLabel: 'Shape the world model', objectIdentifier: 'WM-1' });
    expect(model.requests[0].inputs).toEqual([{ name: 'description', label: 'World description', kind: 'world description' }]);
    expect(model.requests[0].instructions).toContain('The things.');
    // Shaping for the first time, the guide reads only the world model: it has no version yet.
    expect(model.requests[0].records).toHaveLength(1);

    const done = await g.answer(ava, c.conversation, 'We keep track of claims, policies and adjusters.');
    expect(done.proposal!.values[0].quotes).toEqual(['claims, policies and adjusters']);
    await g.commit(ava, 'WM-1', SHAPE, { description: done.proposal!.values[0].value }, undefined, undefined, done.proposal!.proposal);

    expect(stateOf(g, 'WM-1', 'worldModelStatus')).toEqual([`${ST}WorldModelStatus-drafted`]);
    expect(versionsOf(g, worldModel)).toEqual([['WMV-1', `${ST}VersionStatus-current`]]);
    const version = iriOf(g, 'WMV-1');
    expect(JSON.parse(one(g, `SELECT ?d WHERE { <${version}> p:worldDescription ?d }`)[0].d)).toEqual(description);
    expect(one(g, `SELECT ?who ?on WHERE { <${version}> <${S}draftedBy> ?who ; <${S}draftedOn> ?on }`)).toEqual([{ who: ava.person, on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }]);
  });

  it('shaping again reads the current version, supersedes it and adds a new current one', async () => {
    const first = claimsDescription();
    const second = { ...claimsDescription(), world: { ...claimsDescription().world, purpose: 'Claims, now with reopening.' } };
    const model = new ScriptedModel([propose(first), q('What is different now?'), propose(second)]);
    const g = open(model);
    const { worldModel } = await newProject(g);

    const a = await g.talk(ava, 'WM-1', SHAPE);
    await g.commit(ava, 'WM-1', SHAPE, { description: a.proposal!.values[0].value }, undefined, undefined, a.proposal!.proposal);
    await g.commit(ava, 'WM-1', ACCEPT);
    expect(stateOf(g, 'WM-1', 'worldModelStatus')).toEqual([`${ST}WorldModelStatus-accepted`]);

    const b = await g.talk(ava, 'WM-1', SHAPE);
    // The guide is given the current version with the world model.
    expect(model.requests[1].records).toHaveLength(2);
    expect(model.requests[1].records[1]).toContain('WMV-1');
    const done = await g.answer(ava, b.conversation, 'A claim can be reopened after it is closed.');
    await g.commit(ava, 'WM-1', SHAPE, { description: done.proposal!.values[0].value }, undefined, undefined, done.proposal!.proposal);

    expect(stateOf(g, 'WM-1', 'worldModelStatus')).toEqual([`${ST}WorldModelStatus-drafted`]);
    expect(versionsOf(g, worldModel)).toEqual([
      ['WMV-1', `${ST}VersionStatus-superseded`],
      ['WMV-2', `${ST}VersionStatus-current`],
    ]);
    expect(JSON.parse(one(g, `SELECT ?d WHERE { <${iriOf(g, 'WMV-2')}> p:worldDescription ?d }`)[0].d).world.purpose).toBe('Claims, now with reopening.');
  });

  it('a description that does not compile is refused, and the world model is unchanged', async () => {
    const g = open();
    await newProject(g);
    const reasons = (await rejected(g.commit(ava, 'WM-1', SHAPE, { description: JSON.stringify({ ...claimsDescription(), roles: [] }) }))).reasons;
    expect(reasons.length).toBeGreaterThan(0);
    expect(stateOf(g, 'WM-1', 'worldModelStatus')).toEqual([`${ST}WorldModelStatus-notYetDescribed`]);
    expect(one(g, `SELECT ?v WHERE { ?v a <${S}WorldModelVersion> }`)).toEqual([]);
  });

  it('Accept the world model needs it drafted', async () => {
    const g = open();
    await newProject(g);
    const offered = (await g.methods(ava, 'WM-1')).find((m) => m.method === ACCEPT)!;
    expect(offered.available).toBe(false);
    expect(offered.blocks).toContain('The world model is not drafted');
  });
});
