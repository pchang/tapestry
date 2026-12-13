// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { memoryExports, readGrantsExport, type Gateway, GatewayError } from './gateway';
import { openGateway, withSeed } from '../test/lifeSciences';

// Importing from another system (platform spec 3.3, Both directions; 3.7, map an outside grant). Journey J12.
vi.setConfig({ testTimeout: 180_000 });

const d = (n: string) => `${NS.d}${n}`;
const ls = (n: string) => `${NS.ls}${n}`;
const p = (n: string) => `${NS.p}${n}`;
const kai = { person: d('person-kai') };
const amara = { person: d('person-amara') };
const noor = { person: d('person-noor') };
const TODAY = '2026-12-13';
const clock = () => new Date(`${TODAY}T10:00:00Z`);
const SYSTEM = 'OutsideSystem-1';
const EXPORT = readFileSync(new URL('../../../../templates/life-sciences/data/exports/northbridge-edc-export.csv', import.meta.url), 'utf8');
const file = (text = EXPORT, name = 'northbridge-edc-export.csv') => JSON.stringify({ name, text });
const SITE_ADMIN = [`mayAccess@${ls('Site')}`, `mayEdit@${ls('Site')}`].join(' ');

const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;

async function reasons(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error.reasons.join(' ');
    throw error;
  }
  throw new Error('expected the gateway to refuse');
}

/** What an import made for each person, by name. */
const lines = (g: Gateway, importId: string) =>
  Object.fromEntries(
    select(storeOf(g), `SELECT ?name ?outcome (GROUP_CONCAT(DISTINCT ?missing; separator=", ") AS ?notMapped) (SAMPLE(?held) AS ?proposed) WHERE {
        ?i ls:identifier "${importId}" . ?l p:importedIn ?i ; p:importedPerson/rdfs:label ?name ; p:importOutcome ?outcome .
        OPTIONAL { ?l p:grantNotMapped ?missing } OPTIONAL { ?l p:importedMatch ?m . ?x p:proposalOf ?m ; p:proposes ?held } } GROUP BY ?name ?outcome`).map((r) => [
      r.name,
      { outcome: r.outcome.split('-').pop(), ...(r.notMapped ? { notMapped: r.notMapped } : {}), ...(r.proposed ? { proposed: r.proposed } : {}) },
    ]),
  );

const importRow = (g: Gateway, id: string) =>
  select(storeOf(g), `SELECT ?read ?added ?made ?stopped ?name ?sum ?at WHERE { ?i ls:identifier "${id}" ; p:peopleRead ?read ; p:peopleAdded ?added ; p:matchesMade ?made ;
      p:peopleStopped ?stopped ; p:exportName ?name ; p:exportChecksum ?sum ; p:exportLocation ?at }`)[0];

/** Kai maps EDC Site Admin; Amara approves and applies it. Returns the change set. */
async function mapSiteAdmin(g: Gateway) {
  const drafted = await g.commit(kai, SYSTEM, p('MapOutsideGrant'), { grant: 'EDC Site Admin', permissions: SITE_ADMIN, reason: 'Site admins keep site details current' });
  const changeSet = drafted.created[0];
  expect(await reasons(g.commit(kai, changeSet, p('ApproveChangeSet')))).toContain('You drafted this change set');
  expect(await reasons(g.commit(noor, changeSet, p('ApproveChangeSet')))).toContain('Only an owner of OutsideSystem-1');
  await g.commit(amara, changeSet, p('ApproveChangeSet'));
  await g.commit(amara, changeSet, p('ApplyChangeSet'));
  return changeSet;
}

describe('reading a grants export', () => {
  it('reads people by email, with their grants, whatever the column order and quoting', () => {
    expect(readGrantsExport('Grant,EMAIL,Name\n"Site, admin",A@x.example,"Ann ""A"" Lee"\nMonitor,a@x.example,\n')).toEqual([
      { email: 'a@x.example', name: 'Ann "A" Lee', grants: ['Site, admin', 'Monitor'] },
    ]);
    expect(readGrantsExport(EXPORT).map((x) => [x.name, x.grants.length])).toEqual([['Sofia Lindqvist', 2], ['Tomás Herrera', 1], ['Hana Ito', 3]]);
  });

  it('says why it cannot read a file', () => {
    expect(() => readGrantsExport('name,grant\nA,B')).toThrow('names no email column');
    expect(() => readGrantsExport('name,email,grant\nA,not-an-email,B')).toThrow('row 2 has no valid email');
    expect(() => readGrantsExport('name,email,grant\n"A,a@x.example,B')).toThrow('a quoted field is not closed');
    expect(() => readGrantsExport('name,email,grant\n')).toThrow('lists nobody');
  });
});

describe('J12: importing a CRO’s people', () => {
  it('makes a role match for each person whose grants are mapped, and names the one whose grant is not', async () => {
    const exports = memoryExports();
    const g = withSeed([], { now: clock, exports });
    const people = select(storeOf(g), `SELECT ?x WHERE { ?x a p:Person }`).length;
    const result = await g.commit(kai, SYSTEM, p('ImportGrantsExport'), { file: file(), reason: 'Northbridge monitors join the Phase II study' });
    const id = select(storeOf(g), `SELECT ?id WHERE { <${result.created[0]}> ls:identifier ?id }`)[0].id;
    const row = importRow(g, id);
    expect(row).toMatchObject({ read: '3', added: '2', made: '2', stopped: '1', name: 'northbridge-edc-export.csv' });
    // Kept as given, by its checksum; the commit records the file's name and checksum, never its text.
    expect(exports.read(row.at)).toBe(EXPORT);
    expect(select(storeOf(g), `SELECT ?v WHERE { GRAPH ?c { ?c p:inputValue ?iv . ?iv rdf:value ?v } FILTER(CONTAINS(STR(?v), "sofia")) }`)).toEqual([]);
    expect(select(storeOf(g), `SELECT ?x WHERE { ?x a p:Person }`).length).toBe(people + 2);
    expect(select(storeOf(g), `SELECT ?e WHERE { ?x a p:Person ; rdfs:label "Tomás Herrera" ; p:email ?e }`)[0].e).toBe('tomas.herrera@northbridge-cro.example');

    expect(lines(g, id)).toEqual({
      'Sofia Lindqvist': { outcome: 'matchMade', proposed: d('variant-cra-requery') },
      'Tomás Herrera': { outcome: 'matchMade', proposed: ls('ClinicalResearchAssociate') },
      'Hana Ito': { outcome: 'notMapped', notMapped: 'EDC Site Admin' },
    });
    // Nothing is granted by an import: the matches wait for a person.
    expect(select(storeOf(g), `SELECT ?h WHERE { ?h a p:Holding ; p:holder/p:email ?e FILTER(CONTAINS(?e, "northbridge")) }`)).toEqual([]);
    const reason = select(storeOf(g), `SELECT ?why WHERE { ?m p:fromImport ?i ; p:matchReason ?why . ?i ls:identifier "${id}" } LIMIT 1`)[0].why;
    expect(reason).toBe('Northbridge monitors join the Phase II study');
  });

  it('keeps the export beside the journal, and reads it after a restart', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'imports-')), 'journal.jsonl');
    const g = openGateway(path, { now: clock });
    await g.commit(kai, SYSTEM, p('ImportGrantsExport'), { file: file(), reason: 'Northbridge monitors join the Phase II study' });
    const at = importRow(g, 'GrantsImport-1').at;
    expect(existsSync(join(dirname(path), at))).toBe(true);
    expect(readFileSync(join(dirname(path), at), 'utf8')).toBe(EXPORT);
    expect(readFileSync(path, 'utf8')).not.toContain('sofia.lindqvist@northbridge-cro.example,EDC');
    const again = openGateway(path, { now: clock });
    expect(importRow(again, 'GrantsImport-1')).toMatchObject({ read: '3', made: '2' });
  });

  it('maps the missing grant through a change set another owner approves, then imports the same export again', async () => {
    const g = withSeed([], { now: clock });
    await g.commit(kai, SYSTEM, p('ImportGrantsExport'), { file: file(), reason: 'Northbridge monitors join the Phase II study' });
    const drafted = await g.preview(kai, SYSTEM, p('MapOutsideGrant'), { grant: 'EDC Site Admin', permissions: SITE_ADMIN, reason: 'Site admins keep site details current' });
    expect(drafted.changes.map((c) => c.newValue)).toContain('Map "EDC Site Admin" of Northbridge EDC to 2 permissions: Site admins keep site details current.');

    const changeSet = await g.commit(kai, SYSTEM, p('MapOutsideGrant'), { grant: 'EDC Site Admin', permissions: SITE_ADMIN, reason: 'Site admins keep site details current' }).then((r) => r.created[0]);
    const impact = await g.structureImpact(changeSet, 'apply');
    expect(impact.structure).toEqual(['Northbridge EDC: EDC Site Admin is mapped to 2 permissions', 'Hana Ito, imported in GrantsImport-1: holds EDC Site Admin, so an import reads them differently']);
    expect(impact.notConforming).toEqual([]);
    await g.commit(amara, changeSet, p('ApproveChangeSet'));
    await g.commit(amara, changeSet, p('ApplyChangeSet'));
    expect(select(storeOf(g), `SELECT ?id WHERE { ?x p:outsideGrantName "EDC Site Admin" ; a p:OutsideGrant ; ls:identifier ?id }`)).toEqual([{ id: 'OutsideGrant-3' }]);

    await g.commit(kai, SYSTEM, p('ImportGrantsExport'), { file: file(), reason: 'Site Admin is mapped now' });
    const again = lines(g, 'GrantsImport-2');
    expect(again['Sofia Lindqvist'].outcome).toBe('matchWaiting');
    expect(again['Tomás Herrera'].outcome).toBe('matchWaiting');
    expect(again['Hana Ito'].outcome).toBe('matchMade');
    expect(importRow(g, 'GrantsImport-2')).toMatchObject({ read: '3', added: '0', made: '1', stopped: '0' });
    const hana = again['Hana Ito'].proposed!;
    expect(select(storeOf(g), `SELECT ?r WHERE { <${hana}> a p:Variant ; p:variantOf ?r }`)[0].r).toBe(ls('ClinicalResearchAssociate'));
  });

  it('rolls a mapping back, and refuses one that changes nothing', async () => {
    const g = withSeed([], { now: clock });
    const changeSet = await mapSiteAdmin(g);
    expect(await reasons(g.commit(kai, SYSTEM, p('MapOutsideGrant'), { grant: 'EDC Site Admin', permissions: SITE_ADMIN, reason: 'Again' }))).toContain('already means exactly these permissions');
    await g.commit(amara, changeSet, p('RollBackChangeSet'));
    expect(select(storeOf(g), `SELECT ?x WHERE { ?x p:outsideGrantName "EDC Site Admin" ; a p:OutsideGrant }`)).toEqual([]);
    expect(select(storeOf(g), `SELECT ?x WHERE { ?x p:mayEdit ${'<' + ls('Site') + '>'} ; ^p:means ?g }`)).toEqual([]);
  });

  it('refuses a mapping whose permissions are not consistent, a file it cannot read, and an agent', async () => {
    const g = withSeed([], { now: clock });
    expect(await reasons(g.commit(kai, SYSTEM, p('MapOutsideGrant'), { grant: 'EDC Lock', permissions: `mayRun@${ls('LockStudy')}`, reason: 'Locks' }))).toContain('reaches no type it applies to');
    expect(await reasons(g.commit(kai, SYSTEM, p('ImportGrantsExport'), { file: file('name,grant\nA,B'), reason: 'Try' }))).toContain('The export cannot be read: its header row names no email column');
    expect(await reasons(g.commit(kai, SYSTEM, p('ImportGrantsExport'), { file: '{}', reason: 'Try' }))).toContain('Export: give a file');
    const agent = { person: d('agent-northbridge'), client: { name: 'northbridge-query-agent', version: '1.4.0' }, reason: 'Import' };
    expect(await reasons(g.commit(agent, SYSTEM, p('ImportGrantsExport'), { file: file(), reason: 'Try' }))).not.toBe('');
  });

  it('offers a file input, and a mapping’s permissions starting from nothing', async () => {
    const g = withSeed([], { now: clock });
    const importing = await g.compose(kai, SYSTEM, p('ImportGrantsExport'));
    expect(importing.inputs.map((i) => [i.name, i.kind])).toEqual([['file', 'file'], ['reason', 'text']]);
    const mapping = await g.compose(kai, SYSTEM, p('MapOutsideGrant'));
    expect(mapping.inputs.find((i) => i.name === 'permissions')).toMatchObject({ permissions: true, default: '' });
  });
});
