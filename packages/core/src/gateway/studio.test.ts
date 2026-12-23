// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUDIO } from '@pablo/template-studio';
import { NS, select } from '../ontology/ontology';
import type { AskingModel, AskingReply, AskingRequest } from './asking';
import { GatewayError, type Gateway } from './gateway';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SignIn } from './auth';
import { createGatewayServer, type HttpOptions } from './http';
import { checkWorldDescription, withTemplate, worldPublisher } from './node';
import { PublishError, type PublishingRepository } from './github';
import { NO_PUBLISHING_REPOSITORY } from './gateway';
import { Worlds } from './worlds';
import { claimsDescription } from '../test/claimsDescription';
import { fraudDescription } from '../test/fraudDescription';

// The Studio (spec/domain-studio.md) as the platform builds it from its ontology and seed: domain models shaped by talking
// them through with the modeling skill, world models joining their accepted versions through the joining skill, taking a
// newer version, and projects using a world model's version. The models are scripted; the Claude adapter's tests are in
// adapters/anthropic.
vi.setConfig({ testTimeout: 30_000 });

const S = 'https://w3id.org/pablo-platform/studio#';
const ST = 'https://w3id.org/pablo-platform/studio/term#';
const ava = { person: `${NS.d}person-ava-lindqvist` };
const SHAPE = `${S}ShapeDomainModel`;
const ACCEPT = `${S}AcceptDomainModel`;
const JOIN = `${S}ShapeJoins`;
const ACCEPT_WORLD = `${S}AcceptWorldModel`;
const TAKE = `${S}TakeNewerVersion`;
const MOVE = `${S}MoveToNewerVersion`;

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

const open = (model?: AskingModel, extra: string[] = []) => withTemplate(STUDIO, extra, { checkWorld: checkWorldDescription, ...(model ? { askingModel: model } : {}) });
const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
const one = (g: Gateway, query: string) => select(storeOf(g), query);
const iriOf = (g: Gateway, identifier: string) => one(g, `SELECT ?o WHERE { ?o p:identifier "${identifier}" }`)[0].o;
const stateOf = (g: Gateway, identifier: string, dimension: string) =>
  one(g, `SELECT ?v WHERE { ?o p:identifier "${identifier}" ; <${S}${dimension}> ?v }`).map((r) => r.v);
const versionsOf = (g: Gateway, model: string) =>
  one(g, `SELECT ?id ?status WHERE { ?v <${S}versionOf> <${model}> ; p:identifier ?id ; ?dim ?status . ?dim a p:StateDimension } ORDER BY ?id`).map((r) => [r.id, r.status]);
const linked = (g: Gateway, identifier: string, relationship: string) =>
  one(g, `SELECT ?id WHERE { ?o p:identifier "${identifier}" ; <${S}${relationship}> ?v . ?v p:identifier ?id } ORDER BY ?id`).map((r) => r.id);

async function rejected(promise: Promise<unknown>): Promise<GatewayError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('Expected the gateway to refuse');
}

/** A domain model, created and, when given a description, shaped and accepted. */
async function domainModel(g: Gateway, name: string, description?: unknown) {
  const { created } = await g.create(ava, `${S}DomainModel`, { name, about: `The ${name.toLowerCase()} area.` });
  const id = g.read(ava, created[0]).identifier;
  if (description) {
    await g.commit(ava, id, SHAPE, { description: JSON.stringify(description) });
    await g.commit(ava, id, ACCEPT);
  }
  return id;
}

const world = { name: 'claims-operation', label: 'Claims operation', purpose: 'Claims and the fraud they sometimes hide.' };
const joins = {
  same: [{ first: { domain: 'Claims', type: 'Claim' }, second: { domain: 'Fraud', type: 'Claim' } }],
  widens: [{ role: 'Adjuster', worksIn: ['Fraud'], reaches: ['Referral'] }],
};

/** Claims and fraud, each a domain model accepted at DMV-1 and DMV-2, and a world model joining them, not yet described. */
async function twoAreas(g: Gateway) {
  await domainModel(g, 'Claims', claimsDescription());
  await domainModel(g, 'Fraud', fraudDescription());
  const form = g.createForm(ava, `${S}WorldModel`);
  const field = form.fields.find((f) => f.name === 'joins')!;
  const { created } = await g.create(ava, `${S}WorldModel`, { name: 'Claims operation', about: 'Claims and fraud, joined.', joins: field.choices!.map((c) => c.value).join(' ') });
  return g.read(ava, created[0]).identifier;
}

const PT = NS.p;
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><rect width="40" height="10" fill="#0f766e"/></svg>';
/** A look's fields as a create form takes them. */
const lookValues = (over: Record<string, string> = {}) => ({
  name: 'Acme',
  productName: 'Acme Claims',
  brandColor: '#0F766E',
  typeface: `${PT}Typeface-inter`,
  cornerRadius: `${PT}CornerRadius-round`,
  density: `${PT}Density-roomy`,
  surfaces: `${PT}Surfaces-translucent`,
  ...over,
});
/** A design system variation, DSV-1 unless others exist. */
async function variation(g: Gateway, over: Record<string, string> = {}) {
  const { created } = await g.create(ava, `${S}DesignSystemVariation`, lookValues(over));
  return created[0];
}

/** The two areas joined, the world model accepted at WMV-1. */
async function joinedWorld(g: Gateway) {
  const wm = await twoAreas(g);
  await g.commit(ava, wm, JOIN, { joins: JSON.stringify({ world, joins }) });
  await g.commit(ava, wm, ACCEPT_WORLD);
  return wm;
}

describe('the Studio’s ontology', () => {
  const g = open();
  const q = (query: string) => one(g, query);
  const studio = `FILTER(STRSTARTS(STR(?t), "https://w3id.org/pablo-platform/studio"))`;

  it('uses no blank nodes, except RDF lists, and versions every ontology', () => {
    expect(q(`SELECT DISTINCT ?s WHERE { ?s ?p ?o FILTER(isBlank(?s)) FILTER NOT EXISTS { ?s rdf:first ?f } }`)).toEqual([]);
    expect(q(`SELECT ?t WHERE { ?t a owl:Ontology ${studio} FILTER NOT EXISTS { ?t owl:versionInfo ?v } }`)).toEqual([]);
  });

  it('labels and describes every type, relationship, state dimension, method and role', () => {
    const types = q(`SELECT ?l WHERE { ?t a p:ObjectType ; rdfs:label ?l ${studio} } ORDER BY ?l`).map((r) => r.l);
    expect(types).toEqual(['Design system variation', 'Design system version', 'Domain model', 'Domain model version', 'Project', 'Publication', 'World model', 'World model version']);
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

  it('declares what each guide reads: the current version, and for joining, the versions joined', () => {
    expect(q(`SELECT ?rel ?state WHERE { <${S}ModelingSkill> p:reads ?r . ?r p:alongInverse ?rel ; p:inState ?state }`)).toEqual([
      { rel: `${S}versionOf`, state: `${ST}VersionStatus-current` },
    ]);
    expect(q(`SELECT ?rel WHERE { <${S}JoiningSkill> p:reads ?r . ?r p:along ?rel }`)).toEqual([{ rel: `${S}joins` }]);
  });
});

describe('domain models', () => {
  it('loads from its template: Ava holds Modeler, and there is nothing yet', () => {
    const g = open();
    expect(one(g, `SELECT ?r WHERE { ?h p:holder <${ava.person}> ; p:holds ?r }`).map((r) => r.r)).toEqual([`${S}Modeler`]);
    expect(one(g, `SELECT ?o WHERE { ?o a ?t . ?t p:inDomain <${S}Studio> }`)).toEqual([]);
  });

  it('a new domain model is not yet described, and versions are made only through methods', async () => {
    const g = open();
    const id = await domainModel(g, 'Claims');
    expect(id).toBe('DM-1');
    expect(g.read(ava, id).title).toBe('Claims');
    expect(stateOf(g, id, 'domainModelStatus')).toEqual([`${ST}ModelStatus-notYetDescribed`]);
    await expect(g.create(ava, `${S}DomainModelVersion`, {})).rejects.toBeInstanceOf(GatewayError);
    await expect(g.create(ava, `${S}WorldModelVersion`, {})).rejects.toBeInstanceOf(GatewayError);
  });

  it('Shape the domain model is talked through with the modeling skill, and accepting its proposal adds a current version', async () => {
    const description = claimsDescription();
    const model = new ScriptedModel([q('What does your team keep track of?'), propose(description, ['claims, policies and adjusters'])]);
    const g = open(model);
    const id = await domainModel(g, 'Claims');

    const composed = await g.compose(ava, id, SHAPE);
    expect(composed.archetype.label).toBe('Talk it through');
    // The description is reviewed part by part, so the page is told the input takes one.
    expect(composed.inputs.find((i) => i.name === 'description')).toMatchObject({ kind: 'text', worldDescription: true });
    const c = await g.talk(ava, id, SHAPE);
    expect(c).toMatchObject({ skillLabel: 'Modeling', methodLabel: 'Shape the domain model', objectIdentifier: id });
    expect(model.requests[0].instructions).toContain('Describe this one area only.');
    expect(model.requests[0].records).toHaveLength(1);

    const done = await g.answer(ava, c.conversation, 'We keep track of claims, policies and adjusters.');
    expect(done.proposal!.values[0].quotes).toEqual(['claims, policies and adjusters']);
    const committed = await g.commit(ava, id, SHAPE, { description: done.proposal!.values[0].value }, undefined, undefined, done.proposal!.proposal);
    expect(committed.changes.find((ch) => ch.property === `${NS.p}worldDescription`)?.newLabel).toBe('the world Claims, as reviewed');

    expect(stateOf(g, id, 'domainModelStatus')).toEqual([`${ST}ModelStatus-drafted`]);
    expect(versionsOf(g, iriOf(g, id))).toEqual([['DMV-1', `${ST}VersionStatus-current`]]);
    expect(JSON.parse(one(g, `SELECT ?d WHERE { <${iriOf(g, 'DMV-1')}> p:worldDescription ?d }`)[0].d)).toEqual(description);
    expect(g.read(ava, 'DMV-1').title).toMatch(/^Claims, drafted \d{4}-\d{2}-\d{2}$/);
  });

  it('shaping again reads the current version, supersedes it and adds a new current one', async () => {
    const second = { ...claimsDescription(), world: { ...claimsDescription().world, purpose: 'Claims, now with reopening.' } };
    const model = new ScriptedModel([q('What is different now?'), propose(second)]);
    const g = open(model);
    const id = await domainModel(g, 'Claims', claimsDescription());
    expect(stateOf(g, id, 'domainModelStatus')).toEqual([`${ST}ModelStatus-accepted`]);

    const b = await g.talk(ava, id, SHAPE);
    expect(model.requests[0].records).toHaveLength(2);
    expect(model.requests[0].records[1]).toContain('DMV-1');
    const done = await g.answer(ava, b.conversation, 'A claim can be reopened after it is closed.');
    await g.commit(ava, id, SHAPE, { description: done.proposal!.values[0].value }, undefined, undefined, done.proposal!.proposal);

    expect(stateOf(g, id, 'domainModelStatus')).toEqual([`${ST}ModelStatus-drafted`]);
    expect(versionsOf(g, iriOf(g, id))).toEqual([
      ['DMV-1', `${ST}VersionStatus-superseded`],
      ['DMV-2', `${ST}VersionStatus-current`],
    ]);
  });

  it('a description of several areas, or one that does not compile, is refused, and the domain model is unchanged', async () => {
    const g = open();
    const id = await domainModel(g, 'Claims');
    const areas = { ...claimsDescription(), domains: [{ label: 'Claims', purpose: 'Claims.' }] };
    expect((await rejected(g.commit(ava, id, SHAPE, { description: JSON.stringify(areas) }))).reasons).toEqual([
      'Domain description describes one area of work, so it names no areas: describe each area as its own domain model, and join them in a world model',
    ]);
    expect((await rejected(g.commit(ava, id, SHAPE, { description: JSON.stringify({ ...claimsDescription(), roles: [] }) }))).reasons.length).toBeGreaterThan(0);
    expect(stateOf(g, id, 'domainModelStatus')).toEqual([`${ST}ModelStatus-notYetDescribed`]);
    expect(one(g, `SELECT ?v WHERE { ?v a <${S}DomainModelVersion> }`)).toEqual([]);
  });

  it('Accept the domain model needs it drafted', async () => {
    const g = open();
    const id = await domainModel(g, 'Claims');
    const offered = (await g.methods(ava, id)).find((m) => m.method === ACCEPT)!;
    expect(offered.available).toBe(false);
    expect(offered.blocks).toContain('The domain model is not drafted');
  });
});

describe('world models', () => {
  it('Create asks for the domain models it joins, offering only accepted ones at their current version', async () => {
    const g = open();
    await domainModel(g, 'Claims', claimsDescription());
    await domainModel(g, 'Fraud', fraudDescription());
    await domainModel(g, 'Drafts only');
    const field = g.createForm(ava, `${S}WorldModel`).fields.find((f) => f.name === 'joins')!;
    expect(field).toMatchObject({ kind: 'object', many: true, required: true, label: 'Domain model versions' });
    expect(field.choices!.map((c) => c.label)).toEqual([expect.stringMatching(/^DMV-1 · Claims, drafted/), expect.stringMatching(/^DMV-2 · Fraud, drafted/)]);
    // None is refused; an unaccepted domain model's version cannot be given.
    expect((await rejected(g.create(ava, `${S}WorldModel`, { name: 'W', about: 'W.' }))).reasons).toContain('Domain model versions is required');
    const { created } = await g.create(ava, `${S}WorldModel`, { name: 'W', about: 'W.', joins: field.choices!.map((c) => c.value).join(' ') });
    const wm = g.read(ava, created[0]).identifier;
    expect(linked(g, wm, 'joins')).toEqual(['DMV-1', 'DMV-2']);
    expect(stateOf(g, wm, 'worldModelStatus')).toEqual([`${ST}ModelStatus-notYetDescribed`]);
    // What it joins is changed only by methods.
    expect((await g.editForm(ava, wm)).fields.map((f) => f.name)).not.toContain('joins');
  });

  it('Shape the joins is talked through with the joining skill, which reads the versions joined, and makes a version using them', async () => {
    const reply: AskingReply = { values: [{ name: 'joins', value: JSON.stringify({ world, joins }), quotes: [] }], reasoning: 'From what you said.', model: 'test-asker-2026' };
    const model = new ScriptedModel([q('Is a claim in fraud the same claim as in claims handling?'), reply]);
    const g = open(model);
    const wm = await twoAreas(g);
    expect((await g.compose(ava, wm, JOIN)).inputs[0]).toMatchObject({ name: 'joins', kind: 'text', joins: true });

    const c = await g.talk(ava, wm, JOIN);
    expect(c).toMatchObject({ skillLabel: 'Joining', methodLabel: 'Shape the joins' });
    // It reads the world model and both versions it joins.
    expect(model.requests[0].records).toHaveLength(3);
    expect(model.requests[0].records.join('\n')).toContain('Referrals of suspicious claims');
    const done = await g.answer(ava, c.conversation, 'Yes, it is the same claim.');
    const committed = await g.commit(ava, wm, JOIN, { joins: done.proposal!.values[0].value }, undefined, undefined, done.proposal!.proposal);
    expect(committed.refusals).toBeUndefined();

    expect(stateOf(g, wm, 'worldModelStatus')).toEqual([`${ST}ModelStatus-drafted`]);
    expect(versionsOf(g, iriOf(g, wm))).toEqual([['WMV-1', `${ST}VersionStatus-current`]]);
    expect(linked(g, 'WMV-1', 'uses')).toEqual(['DMV-1', 'DMV-2']);
    // The version holds the joined world description, the domain descriptions as they are, which compiles.
    const held = JSON.parse(one(g, `SELECT ?d WHERE { <${iriOf(g, 'WMV-1')}> p:worldDescription ?d }`)[0].d);
    expect(held).toEqual({ world, uses: [claimsDescription(), fraudDescription()], joins });
    expect(await checkWorldDescription(held)).toEqual([]);
  });

  it('joins that do not combine are refused with the reasons, naming both parts', async () => {
    const g = open();
    const wm = await twoAreas(g);
    const reasons = (await rejected(g.commit(ava, wm, JOIN, { joins: JSON.stringify({ world, joins: {} }) }))).reasons;
    expect(reasons.some((r) => /Claim/.test(r) && /Claims/.test(r) && /Fraud/.test(r))).toBe(true);
    expect((await rejected(g.commit(ava, wm, JOIN, { joins: '{"joins": {}}' }))).reasons).toEqual(['Joins are not joins in their fixed form: give the world and its joins']);
    expect(versionsOf(g, iriOf(g, wm))).toEqual([]);
  });

  it('Take newer version is offered once a domain model it joins has a newer accepted version, and combines it with the current joins', async () => {
    const g = open();
    const wm = await joinedWorld(g);
    const take = () => g.methods(ava, wm).then((ms) => ms.find((m) => m.method === TAKE)!);
    expect((await take()).blocks).toContain('No domain model it joins has a newer accepted version');

    // Claims is shaped again: drafted, its new version is not yet offered; accepted, it is.
    const reopened = { ...claimsDescription(), world: { ...claimsDescription().world, purpose: 'Claims, now with reopening.' } };
    await g.commit(ava, 'DM-1', SHAPE, { description: JSON.stringify(reopened) });
    expect((await take()).available).toBe(false);
    await g.commit(ava, 'DM-1', ACCEPT);
    expect((await take()).available).toBe(true);
    const choices = (await g.compose(ava, wm, TAKE)).inputs[0].choices!.map((c) => c.label);
    expect(choices).toEqual([expect.stringMatching(/^DMV-3 · Claims/)]);

    const result = await g.commit(ava, wm, TAKE, { version: 'DMV-3' });
    expect(result.refusals).toBeUndefined();
    expect(linked(g, wm, 'joins')).toEqual(['DMV-2', 'DMV-3']);
    expect(versionsOf(g, iriOf(g, wm))).toEqual([
      ['WMV-1', `${ST}VersionStatus-superseded`],
      ['WMV-2', `${ST}VersionStatus-current`],
    ]);
    expect(linked(g, 'WMV-2', 'uses')).toEqual(['DMV-2', 'DMV-3']);
    // The old version keeps what it used.
    expect(linked(g, 'WMV-1', 'uses')).toEqual(['DMV-1', 'DMV-2']);
    const held = JSON.parse(one(g, `SELECT ?d WHERE { <${iriOf(g, 'WMV-2')}> p:worldDescription ?d }`)[0].d);
    expect(held).toEqual({ world, uses: [fraudDescription(), reopened], joins }); // in the order of the versions' identifiers
    expect(stateOf(g, wm, 'worldModelStatus')).toEqual([`${ST}ModelStatus-drafted`]);
    expect((await take()).available).toBe(false);
  });

  it('when the newer version no longer combines, it is taken without a new version, and the refusals are returned', async () => {
    const g = open();
    const wm = await joinedWorld(g);
    // Fraud's Claim now has a summary that is a number, where the claims area's is text.
    const changed = fraudDescription();
    changed.types[0].properties = [{ label: 'summary', kind: 'number' }];
    changed.examples = changed.examples!.map((e) => (e.type === 'Claim' ? { ...e, properties: { summary: 3 } } : e));
    await g.commit(ava, 'DM-2', SHAPE, { description: JSON.stringify(changed) });
    await g.commit(ava, 'DM-2', ACCEPT);
    const result = await g.commit(ava, wm, TAKE, { version: 'DMV-3' });
    expect(result.refusals).toEqual([expect.stringMatching(/Claim.*summary/)]);
    expect(result.created).toEqual([]);
    // The newer version is joined, ready for Shape the joins to settle it; the current version is untouched.
    expect(linked(g, wm, 'joins')).toEqual(['DMV-1', 'DMV-3']);
    expect(versionsOf(g, iriOf(g, wm))).toEqual([['WMV-1', `${ST}VersionStatus-current`]]);
    expect(stateOf(g, wm, 'worldModelStatus')).toEqual([`${ST}ModelStatus-accepted`]);
  });
});

describe('projects', () => {
  it('Create offers only the current version of an accepted world model', async () => {
    const g = open();
    await joinedWorld(g);
    const field = g.createForm(ava, `${S}Project`).fields.find((f) => f.name === 'worldModelVersion')!;
    expect(field).toMatchObject({ kind: 'object', required: true });
    expect(field.choices!.map((c) => c.label)).toEqual([expect.stringMatching(/^WMV-1 · Claims operation/)]);
    const { created } = await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: field.choices![0].value, variation: await variation(g) });
    expect(g.read(ava, created[0]).identifier).toBe('PRJ-1');
    expect(linked(g, 'PRJ-1', 'worldModelVersion')).toEqual(['WMV-1']);
  });

  it('Move to newer version is offered once its world model has a newer accepted version', async () => {
    const g = open();
    const wm = await joinedWorld(g);
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: await variation(g) });
    const move = () => g.methods(ava, 'PRJ-1').then((ms) => ms.find((m) => m.method === MOVE)!);
    expect((await move()).blocks).toContain('Its world model has no newer accepted version');
    await g.commit(ava, wm, JOIN, { joins: JSON.stringify({ world: { ...world, purpose: 'Claims and fraud, again.' }, joins }) });
    expect((await move()).available).toBe(false);
    await g.commit(ava, wm, ACCEPT_WORLD);
    expect((await move()).available).toBe(true);
    await g.commit(ava, 'PRJ-1', MOVE, { version: 'WMV-2' });
    expect(linked(g, 'PRJ-1', 'worldModelVersion')).toEqual(['WMV-2']);
  });
});

describe('publishing (platform spec 3.4, Publishing a world)', () => {
  const PUBLISH = `${S}Publish`;
  const HOLD = `${S}HoldOnVersion`;
  const KEEP = `${S}KeepThisVersion`;

  /** A publishing repository in memory: each commit's folder, files and message, or a refusal. */
  function repository(refuse?: string): PublishingRepository & { commits: { folder: string; files: Record<string, string>; message: string }[] } {
    const commits: { folder: string; files: Record<string, string>; message: string }[] = [];
    return {
      repository: 'acme/published',
      branch: 'main',
      commits,
      async commit(folder, files, message) {
        if (refuse) throw new PublishError([refuse]);
        commits.push({ folder, files, message });
        return { id: `c0ffee${commits.length}`, url: `https://github.com/acme/published/commit/c0ffee${commits.length}` };
      },
    };
  }
  const publishing = (repo: PublishingRepository) => withTemplate(STUDIO, [], { checkWorld: checkWorldDescription, publish: worldPublisher(repo) });
  async function project(g: Gateway) {
    await joinedWorld(g);
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: await variation(g, { logo: LOGO }) });
  }

  it('is not offered without a publishing repository, and says why', async () => {
    const g = open();
    await project(g);
    const publish = (await g.methods(ava, 'PRJ-1')).find((m) => m.method === PUBLISH)!;
    expect(publish).toMatchObject({ available: false });
    expect(publish.blocks).toContain(NO_PUBLISHING_REPOSITORY);
    expect((await rejected(g.commit(ava, 'PRJ-1', PUBLISH, { why: 'For the pilot.' }))).reasons).toEqual([NO_PUBLISHING_REPOSITORY]);
    expect(stateOf(g, 'PRJ-1', 'projectStatus')).toEqual([`${ST}ProjectStatus-notYetPublished`]);
  });

  it('commits the package in the project\'s folder and records the publish, with what it was built from and the commit', async () => {
    const repo = repository();
    const g = publishing(repo);
    await project(g);
    expect((await g.methods(ava, 'PRJ-1')).find((m) => m.method === PUBLISH)).toMatchObject({ available: true });
    const result = await g.commit(ava, 'PRJ-1', PUBLISH, { why: 'For the pilot.' });

    expect(repo.commits).toHaveLength(1);
    const [{ folder, files, message }] = repo.commits;
    expect(folder).toBe('PRJ-1');
    expect(Object.keys(files).sort()).toEqual(['look.css', 'manifest.json', 'ontology.ttl', 'seed.ttl', 'world.json']);
    expect(message).toBe('Publish PRJ-1: Claims app\n\nWhy: For the pilot.\n\nBy Ava Lindqvist, in Pablo Studio.');
    expect(JSON.parse(files['world.json'])).toEqual(JSON.parse(g.worldDescription(ava, 'WMV-1').text));
    const manifest = JSON.parse(files['manifest.json']);
    expect(manifest).toMatchObject({ format: 1, world: { name: 'claims-operation', label: 'Claims operation' }, object: 'PRJ-1', builtFrom: ['WMV-1', 'DSV-1'], settings: ['sign-in'] });
    expect(files['ontology.ttl']).toContain('"Acme Claims"');
    expect(files['look.css']).toContain('html:root[data-look]');

    const record = g.read(ava, result.created[0]);
    // The commit's address is a web address, so the overview can link to it (spec 5.1, Within an object).
    expect(record.webAddresses).toEqual({ 'commit address': ['https://github.com/acme/published/commit/c0ffee1'] });
    expect(g.read(ava, 'PRJ-1').webAddresses).toBeUndefined();
    expect(record.identifier).toBe('PUB-1');
    expect(linked(g, 'PUB-1', 'publicationOf')).toEqual(['PRJ-1']);
    expect(one(g, `SELECT ?id WHERE { ?o p:identifier "PUB-1" ; p:builtFrom ?f . ?f p:identifier ?id } ORDER BY ?id`).map((r) => r.id)).toEqual(['DSV-1', 'WMV-1']);
    expect(one(g, `SELECT ?c ?u ?why WHERE { ?o p:identifier "PUB-1" ; p:commitId ?c ; p:commitUrl ?u ; <${S}reason> ?why }`)).toEqual([
      { c: 'c0ffee1', u: 'https://github.com/acme/published/commit/c0ffee1', why: 'For the pilot.' },
    ]);
    expect(one(g, `SELECT ?by WHERE { ?o p:identifier "PUB-1" ; <${S}publishedBy> ?by }`)).toEqual([{ by: ava.person }]);
    expect(stateOf(g, 'PRJ-1', 'projectStatus')).toEqual([`${ST}ProjectStatus-published`]);

    // Publishing again makes another record and leaves the project published.
    await g.commit(ava, 'PRJ-1', PUBLISH, { why: 'With the new widening.' });
    expect(repo.commits).toHaveLength(2);
    expect(one(g, `SELECT ?id WHERE { ?o <${S}publicationOf> ?p ; p:identifier ?id } ORDER BY ?id`).map((r) => r.id)).toEqual(['PUB-1', 'PUB-2']);
    expect(stateOf(g, 'PRJ-1', 'projectStatus')).toEqual([`${ST}ProjectStatus-published`]);
  });

  it('publishes in the design system version the project is held on, as the look was kept', async () => {
    const repo = repository();
    const g = publishing(repo);
    await project(g);
    await g.commit(ava, 'DSV-1', KEEP, { name: '2026' });
    await g.edit(ava, 'DSV-1', { brandColor: '#6A3FA0' });
    await g.commit(ava, 'PRJ-1', HOLD, { version: 'DSVV-1' });
    await g.commit(ava, 'PRJ-1', PUBLISH, { why: 'Held on 2026.' });
    expect(JSON.parse(repo.commits[0].files['manifest.json']).builtFrom).toEqual(['WMV-1', 'DSVV-1']);
    expect(repo.commits[0].files['ontology.ttl']).toContain('"#0f766e"');
  });

  it('saves nothing when the repository refuses, and says why', async () => {
    const g = publishing(repository('GitHub refused the commit (403: Resource not accessible by personal access token)'));
    await project(g);
    const error = await rejected(g.commit(ava, 'PRJ-1', PUBLISH, { why: 'For the pilot.' }));
    expect(error.status).toBe(502);
    expect(error.reasons).toEqual(['GitHub refused the commit (403: Resource not accessible by personal access token)']);
    expect(one(g, `SELECT ?p WHERE { ?p a <${S}Publication> }`)).toEqual([]);
    expect(stateOf(g, 'PRJ-1', 'projectStatus')).toEqual([`${ST}ProjectStatus-notYetPublished`]);
  });

  it('a publication is never made or edited but by Publish', async () => {
    const g = publishing(repository());
    await project(g);
    await g.commit(ava, 'PRJ-1', PUBLISH, { why: 'For the pilot.' });
    expect((await rejected(g.create(ava, `${S}Publication`, { reason: 'x' }))).reasons).toEqual(['Objects of this type come only through the methods that create them']);
    expect((await rejected(g.edit(ava, 'PUB-1', { reason: 'Changed.' }))).reasons.length).toBeGreaterThan(0);
    expect(one(g, `SELECT ?why WHERE { ?o p:identifier "PUB-1" ; <${S}reason> ?why }`)).toEqual([{ why: 'For the pilot.' }]);
  });
});

describe('looks', () => {
  const KEEP = `${S}KeepThisVersion`;
  const HOLD = `${S}HoldOnVersion`;
  const FOLLOW = `${S}FollowCurrentLook`;

  it('a variation\'s form asks for its name and look, the choices from the platform\'s schemes, in order, a product name on one line', () => {
    const g = open();
    const fields = g.createForm(ava, `${S}DesignSystemVariation`).fields;
    expect(fields.map((f) => [f.name, f.kind, f.required])).toEqual([
      ['name', 'line', true],
      ['productName', 'line', true],
      ['brandColor', 'color', true],
      ['typeface', 'choice', true],
      ['cornerRadius', 'choice', true],
      ['density', 'choice', true],
      ['surfaces', 'choice', true],
      ['logo', 'svg', false],
    ]);
    expect(fields.find((f) => f.name === 'cornerRadius')!.choices!.map((c) => c.label)).toEqual(['Sharp', "PatternFly's", 'Round']);
    expect(fields.find((f) => f.name === 'typeface')!.choices!.map((c) => c.label)).toEqual(['Inter', 'Red Hat']);
  });

  it('keeps a brand color that passes, as a lower-case hex, and reads the look among its details', async () => {
    const g = open();
    const dsv = await variation(g, { logo: LOGO });
    const view = g.read(ava, dsv);
    expect(view.identifier).toBe('DSV-1');
    expect(view.title).toBe('Acme');
    expect(view.properties).toMatchObject({ 'brand color': '#0f766e', 'corner radius': 'Round', density: 'Roomy', typeface: 'Inter', logo: 'An SVG logo, 1 KB', 'product name': 'Acme Claims' });
    expect(g.lookOf(ava, dsv)).toEqual({ productName: 'Acme Claims', logo: LOGO, brandColor: '#0f766e', typeface: 'inter', cornerRadius: 'round', density: 'roomy', surfaces: 'translucent' });
  });

  it('refuses a teal too light on white, naming the pair and its ratio, with a darker teal that passes', async () => {
    const g = open();
    const error = await rejected(variation(g, { brandColor: '#2EC4B6' }));
    expect(error.status).toBe(400);
    expect(error.reasons[0]).toMatch(/^Brand color: #2EC4B6 is too light: the color against white is 2\.\d\d:1, under 4\.5:1; .* (#[0-9A-F]{6}) is the nearest that passes\.$/);
    const nearest = error.reasons[0].match(/(#[0-9A-F]{6}) is the nearest/)![1];
    expect(g.read(ava, await variation(g, { brandColor: nearest })).properties['brand color']).toBe(nearest.toLowerCase());
    expect((await rejected(variation(g, { brandColor: 'teal' }))).reasons).toEqual(['Brand color must be a hex color, such as #0F766E: teal is not one']);
  });

  it('refuses a logo that runs anything, naming what it holds, and one that is not an SVG', async () => {
    const g = open();
    expect((await rejected(variation(g, { logo: '<svg><script>alert(1)</script></svg>' }))).reasons).toEqual(['Logo holds a script: bring one without it']);
    expect((await rejected(variation(g, { logo: 'GIF89a' }))).reasons).toEqual(['Logo must be an SVG']);
  });

  it('edits a variation as it is, the brand color checked again', async () => {
    const g = open();
    await variation(g);
    await g.edit(ava, 'DSV-1', { cornerRadius: `${PT}CornerRadius-sharp` });
    expect(g.lookOf(ava, 'DSV-1')!.cornerRadius).toBe('sharp');
    expect((await rejected(g.edit(ava, 'DSV-1', { brandColor: '#FFD700' }))).reasons[0]).toMatch(/^Brand color: #FFD700 is too light/);
  });

  it('Keep this version keeps the look as it is now, by name, and it does not change with the variation', async () => {
    const g = open();
    await variation(g);
    await g.commit(ava, 'DSV-1', KEEP, { name: '2026' });
    const kept = g.read(ava, 'DSVV-1');
    expect(kept.title).toBe('Acme, 2026');
    expect(kept.properties).toMatchObject({ 'brand color': '#0f766e', 'corner radius': 'Round', 'kept by': 'Ava Lindqvist' });
    await g.edit(ava, 'DSV-1', { brandColor: '#6A3FA0' });
    expect(g.lookOf(ava, 'DSVV-1')!.brandColor).toBe('#0f766e');
    expect(g.lookOf(ava, 'DSV-1')!.brandColor).toBe('#6a3fa0');
    expect((await rejected(Promise.resolve().then(() => g.createForm(ava, `${S}DesignSystemVersion`)))).reasons).toEqual(['Objects of this type come only through the methods that create them']);
  });

  it('a project is shown in its variation\'s current look, or held on one of its versions, and follows it again', async () => {
    const g = open();
    await joinedWorld(g);
    const dsv = await variation(g);
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: dsv });
    const method = (m: string) => g.methods(ava, 'PRJ-1').then((ms) => ms.find((x) => x.method === m)!);
    expect((await method(HOLD)).blocks).toContain('Its variation has no design system version yet: keep one first');
    expect((await method(FOLLOW)).blocks).toContain("The project already follows its variation's current look");
    expect(g.lookOf(ava, 'PRJ-1')!.brandColor).toBe('#0f766e');

    await g.commit(ava, 'DSV-1', KEEP, { name: '2026' });
    await g.edit(ava, 'DSV-1', { brandColor: '#6A3FA0' });
    expect(g.lookOf(ava, 'PRJ-1')!.brandColor).toBe('#6a3fa0');
    await g.commit(ava, 'PRJ-1', HOLD, { version: 'DSVV-1' });
    expect(linked(g, 'PRJ-1', 'heldOn')).toEqual(['DSVV-1']);
    expect(g.lookOf(ava, 'PRJ-1')!.brandColor).toBe('#0f766e');

    await g.commit(ava, 'PRJ-1', FOLLOW);
    expect(linked(g, 'PRJ-1', 'heldOn')).toEqual([]);
    expect(g.lookOf(ava, 'PRJ-1')!.brandColor).toBe('#6a3fa0');
  });

  it('a project is held only on a version of its own variation', async () => {
    const g = open();
    await joinedWorld(g);
    await variation(g);
    await variation(g, { name: 'Other' });
    await g.commit(ava, 'DSV-2', KEEP, { name: 'Old' });
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: iriOf(g, 'DSV-1') });
    const error = await rejected(g.commit(ava, 'PRJ-1', HOLD, { version: 'DSVV-1' }));
    expect(error.reasons.join(' ')).toMatch(/not one of the allowed choices|no design system version yet/);
    const created = await rejected(g.create(ava, `${S}Project`, { name: 'Other app', about: 'x', worldModelVersion: iriOf(g, 'WMV-1'), variation: iriOf(g, 'DSV-1'), heldOn: iriOf(g, 'DSVV-1') }));
    expect(created.reasons.join(' ')).toContain('A project is held only on a design system version of its own variation');
  });

  it('a project offers Preview of its world model version\'s description', async () => {
    const g = open();
    await joinedWorld(g);
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: await variation(g) });
    expect(g.read(ava, 'PRJ-1').offersPreview).toBe(true);
    expect(g.worldDescription(ava, 'PRJ-1').text).toBe(g.worldDescription(ava, 'WMV-1').text);
  });
});

describe('Preview', () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  async function start(g: Gateway, options: HttpOptions = { developmentMode: true }) {
    const worlds = new Worlds({ name: 'studio', gateway: g });
    const server = createGatewayServer(worlds, options);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    close = () => server.close();
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const api = (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
      fetch(`${origin}${path}`, { ...init, headers: { 'content-type': 'application/json', ...headers } }).then(async (r) => ({ status: r.status, body: await r.json() }));
    const raw = (path: string) => fetch(`${origin}${path}`).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), text: await r.text() }));
    return { api, worlds, raw };
  }
  const asAva = { 'x-pablo-person': 'person-ava-lindqvist' };
  const post = { method: 'POST', body: '{}' };

  /** A domain model with a version, DMV-1, holding the claims world's description. */
  async function shaped(g: Gateway, description: unknown = claimsDescription()) {
    await domainModel(g, 'Claims');
    await g.commit(ava, 'DM-1', SHAPE, { description: JSON.stringify(description) });
  }

  it('drafts from a text over HTTP, settles an assumption and refuses a body larger than a document may be', async () => {
    const description = claimsDescription();
    description.world.source = 'We handle claims.';
    const g = open(new ScriptedModel([propose(description)]));
    const { api } = await start(g);
    const id = await domainModel(g, 'Claims');
    const path = `/worlds/studio/api/objects/${id}/methods/${encodeURIComponent(SHAPE)}`;
    expect((await api(`${path}/talk-start`, asAva)).body).toEqual({ documents: false });
    const drafted = await api(`${path}/draft-from`, asAva, { method: 'POST', body: JSON.stringify({ text: 'We handle claims.' }) });
    expect(drafted.status).toBe(201);
    expect(drafted.body.given).toEqual({ kind: 'text', characters: 17 });
    const [first] = drafted.body.proposal.assumptions;
    expect(first).toMatchObject({ part: 'type:Policy', accepted: false, assumed: 'Nothing you gave says this.' });
    const conversation = `/worlds/studio/api/conversations/${drafted.body.conversation.split('/').pop()}/assumptions`;
    const accepted = await api(conversation, asAva, { method: 'POST', body: JSON.stringify({ part: 'type:Policy', accept: true }) });
    expect(accepted.body.proposal.assumptions[0].accepted).toBe(true);
    expect((await api(conversation, asAva, { method: 'POST', body: JSON.stringify({ part: 'type:Policy' }) })).body.reasons).toEqual(['Accept the assumption, change it in a sentence, or ask for help']);
    const tooLarge = await api(`${path}/draft-from`, asAva, { method: 'POST', body: JSON.stringify({ file: { name: 'a.pdf', data: 'A'.repeat(45 * 1024 * 1024) } }) });
    expect(tooLarge).toEqual({ status: 413, body: { reasons: ['A document is at most 32 MB'] } });
  });

  it('opens a world model version as its joined world', async () => {
    const g = open();
    await joinedWorld(g);
    const { api } = await start(g);
    const opened = await api('/api/objects/WMV-1/preview-world', asAva, post);
    expect(opened.status).toBe(200);
    const at = `/worlds/${opened.body.world}/api`;
    expect((await api(`${at}/objects/REF-1`, { 'x-pablo-person': 'person-ines-okoro' })).body.identifier).toBe('REF-1');
  });

  it('is offered on an object holding a world description, which is not among its details', async () => {
    const g = open();
    await shaped(g);
    const version = g.read(ava, 'DMV-1');
    expect(version.offersPreview).toBe(true);
    expect(Object.keys(version.properties).sort()).toEqual(['drafted by', 'drafted on']);
    expect(g.read(ava, 'DM-1').offersPreview).toBeUndefined();
    expect(g.worldDescription(ava, 'DMV-1').text).toBe(JSON.stringify(claimsDescription()));
    expect(() => g.worldDescription(ava, 'DM-1')).toThrow(/DM-1 holds no world description to preview/);
  });

  it('opens the version as a generated world of its own, named by its description, and opening again returns to it', async () => {
    const g = open();
    await shaped(g);
    const { api, worlds } = await start(g);

    const opened = await api('/api/objects/DMV-1/preview-world', asAva, post);
    expect(opened.status).toBe(200);
    expect(opened.body).toEqual({ world: expect.stringMatching(/^preview-[0-9a-f]{16}$/), address: `/worlds/${opened.body.world}/` });
    expect(worlds.find(opened.body.world)?.preview).toBe(true);

    // The preview world is the claims world, with its example objects, acted in as any of its people.
    const at = `/worlds/${opened.body.world}/api`;
    const tomas = { 'x-pablo-person': 'person-tomas-reyes' };
    expect((await api(`${at}/world`)).body.namespace).toBe('https://w3id.org/pablo-platform/worlds/claims#');
    expect((await api(`${at}/dev/people`)).body.map((p: { name: string }) => p.name)).toContain('Tomás Reyes');
    expect((await api(`${at}/objects/CLM-1`, tomas)).body.identifier).toBe('CLM-1');
    expect((await api(`${at}/objects/CLM-1/methods/AssessClaim`, tomas, { method: 'POST', body: JSON.stringify({ inputs: { finding: 'Covered.' } }) })).status).toBe(201);

    // Opening again returns to the same world, with what was done in it; nothing changed on the version.
    expect((await api('/api/objects/DMV-1/preview-world', asAva, post)).body.world).toBe(opened.body.world);
    expect((await api(`${at}/commits`, tomas)).body).toHaveLength(1);
    expect((await api('/api/commits', asAva)).body).toHaveLength(2);
    // Nothing of the preview reaches the Studio.
    expect((await api('/api/objects/CLM-1', asAva)).status).toBe(404);
  });

  it('opens a project in its look: the stylesheet made as it opens, served with the world, and a changed look opens a new world', async () => {
    const g = open();
    await joinedWorld(g);
    const dsv = await variation(g, { logo: LOGO });
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: dsv });
    const { api, worlds } = await start(g);
    const opened = await api('/api/objects/PRJ-1/preview-world', asAva, post);
    expect(opened.status).toBe(200);
    const at = `/worlds/${opened.body.world}/api`;
    expect((await api(`${at}/world`)).body).toMatchObject({ namespace: 'https://w3id.org/pablo-platform/worlds/claims-operation#', look: { productName: 'Acme Claims', logo: LOGO } });
    // The stylesheet: token values only, the look's palette and choices.
    const sheet = worlds.find(opened.body.world)!.look!.stylesheet;
    expect(sheet).toContain('--pf-t--global--color--brand--200: #0f766e;');
    expect(sheet).toContain('--app-padding--scale: 1.25;');
    // The version's own preview is in no look: it has no stylesheet.
    const version = await api('/api/objects/WMV-1/preview-world', asAva, post);
    expect(version.body.world).not.toBe(opened.body.world);
    expect((await api(`/worlds/${version.body.world}/api/world`)).body.look).toBeUndefined();
    // Changing the variation opens a new world; the one before is unchanged.
    await g.edit(ava, 'DSV-1', { brandColor: '#6A3FA0' });
    const again = await api('/api/objects/PRJ-1/preview-world', asAva, post);
    expect(again.body.world).not.toBe(opened.body.world);
    expect(worlds.find(again.body.world)!.look!.stylesheet).toContain('--pf-t--global--color--brand--200: #6a3fa0;');
  });

  it('serves a world\'s look stylesheet as CSS, publicly, and none where it has no look', async () => {
    const g = open();
    await joinedWorld(g);
    await g.create(ava, `${S}Project`, { name: 'Claims app', about: 'For adjusters.', worldModelVersion: iriOf(g, 'WMV-1'), variation: await variation(g) });
    const { api, raw } = await start(g);
    const opened = await api('/api/objects/PRJ-1/preview-world', asAva, post);
    const sheet = await raw(`/worlds/${opened.body.world}/api/look.css`);
    expect(sheet.status).toBe(200);
    expect(sheet.type).toBe('text/css; charset=utf-8');
    expect(sheet.text).toMatch(/^\/\* Acme Claims's look: token values only/);
    expect((await raw('/api/look.css')).status).toBe(404);
  });

  it('is refused with the reasons when the description does not compile, and for an object holding none', async () => {
    const g = open();
    await domainModel(g, 'Claims');
    // A description that compiled when it was committed, but whose stored text no longer does, as if the compiler changed.
    await g.commit(ava, 'DM-1', SHAPE, { description: JSON.stringify(claimsDescription()) });
    const broken = JSON.stringify({ ...claimsDescription(), roles: [] });
    (storeOf(g) as unknown as { update(sparql: string): void }).update(
      `PREFIX p: <${NS.p}> DELETE { ?v p:worldDescription ?d } INSERT { ?v p:worldDescription ${JSON.stringify(broken)} } WHERE { ?v p:identifier "DMV-1" ; p:worldDescription ?d }`,
    );
    const { api, worlds } = await start(g);
    const refused = await api('/api/objects/DMV-1/preview-world', asAva, post);
    expect(refused.status).toBe(400);
    expect(refused.body.reasons.length).toBeGreaterThan(0);
    const none = await api('/api/objects/DM-1/preview-world', asAva, post);
    expect(none).toEqual({ status: 400, body: { reasons: ['DM-1 holds no world description to preview'] } });
    expect(worlds.names()).toEqual(['studio']);
  });

  it('admits, with sign-in, only an account whose person may read the version', async () => {
    const extra = [`<${NS.d}person-ava-lindqvist> <${NS.p}email> "ava@example.org" .
      <${NS.d}person-noor> a <${NS.p}Person> ; <http://www.w3.org/2000/01/rdf-schema#label> "Noor" ; <${NS.p}email> "noor@example.org" .`];
    const g = open(undefined, extra);
    await shaped(g);
    const accounts: Record<string, { email: string; name: string }> = { ava: { email: 'ava@example.org', name: 'Ava' }, noor: { email: 'noor@example.org', name: 'Noor' }, stranger: { email: 'who@example.org', name: 'Who' } };
    const signIn = { account: async (req: IncomingMessage) => accounts[String(req.headers['x-test-session'])] } as unknown as SignIn;
    const { api } = await start(g, { developmentMode: false, signIn });
    const opened = await api('/api/objects/DMV-1/preview-world', { 'x-test-session': 'ava' }, post);
    expect(opened.status).toBe(200);
    const at = `/worlds/${opened.body.world}/api`;
    // Ava may read the version, so she reaches the preview, acting as any of its people.
    expect((await api(`${at}/objects/CLM-1`, { 'x-test-session': 'ava', 'x-pablo-person': 'person-tomas-reyes' })).status).toBe(200);
    // Noor holds no role in the Studio, and a stranger is no one there: to them the preview is not found.
    expect((await api(`${at}/objects/CLM-1`, { 'x-test-session': 'noor', 'x-pablo-person': 'person-tomas-reyes' })).status).toBe(404);
    expect((await api(`${at}/objects/CLM-1`, { 'x-test-session': 'stranger', 'x-pablo-person': 'person-tomas-reyes' })).status).toBe(404);
    expect((await api(`${at}/objects/CLM-1`, { 'x-pablo-person': 'person-tomas-reyes' })).status).toBe(404);
  });

  it('serves at most the limit at once, stopping the one opened longest ago', async () => {
    const g = open();
    const worlds = new Worlds({ name: 'studio', gateway: g }, 2);
    const build = vi.fn(async () => open());
    const source = { object: 'x', admits: () => true };
    await worlds.openPreview('preview-a', source, build);
    await worlds.openPreview('preview-b', source, build);
    await worlds.openPreview('preview-a', source, build);
    await worlds.openPreview('preview-c', source, build);
    expect(worlds.names()).toEqual(['studio', 'preview-a', 'preview-c']);
    expect(build).toHaveBeenCalledTimes(3);
    // Two opens at once build it once.
    await Promise.all([worlds.openPreview('preview-d', source, build), worlds.openPreview('preview-d', source, build)]);
    expect(build).toHaveBeenCalledTimes(4);
    expect(worlds.names()).toEqual(['studio', 'preview-c', 'preview-d']);
  });
});
