// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { holdingOf, loadLifeSciences, withSeed } from '../test/lifeSciences';
import { accessErrors, accessibleTypes, unseenProperties } from './access';
import { NS, select } from './ontology';

// Each check loads the whole ontology, which takes several seconds while the other test files run alongside.
vi.setConfig({ testTimeout: 30_000 });

// Access in layers (platform spec 3.3, Roles and permissions): a role reaches the types it lists or its shorthands give
// it, and nothing else; it sees every property of them except sensitive ones it is not granted, and any withheld from it.

const ls = (name: string) => `${NS.ls}${name}`;
const prefixes = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .`;
const allTypes = (store: Parameters<typeof select>[0]) => select(store, `SELECT ?t WHERE { ?t a p:ObjectType }`).map((r) => r.t);

describe('the types a role reaches', () => {
  it('are every type for a role with the shorthand, except those it leaves out', () => {
    const { store } = loadLifeSciences();
    const chemist = accessibleTypes(store, ls('ComputationalChemist'));
    const personal = select(store, `SELECT ?t WHERE { ?t p:holdsPersonalData true }`).map((r) => r.t);
    expect(chemist.size).toBe(allTypes(store).length - personal.length);
    expect(chemist.has(ls('Compound'))).toBe(true);
    const withExclusion = loadLifeSciences([`${prefixes} ls:ComputationalChemist p:mayNotAccess ls:Batch .`]).store;
    expect(accessibleTypes(withExclusion, ls('ComputationalChemist')).has(ls('Batch'))).toBe(false);
  });

  it('never cover personal data, which a role reaches only by naming it: the minimum necessary', () => {
    const { store } = loadLifeSciences();
    const personal = select(store, `SELECT ?t WHERE { ?t p:holdsPersonalData true }`).map((r) => r.t);
    const reaches = (role: string) => personal.filter((t) => accessibleTypes(store, ls(role)).has(t)).map((t) => t.replace(/.*[#/]/, '')).sort();
    for (const role of ['ComputationalChemist', 'PortfolioStrategist', 'ProgramLeader', 'ClinicalScientist', 'Biostatistician', 'MedicalWriter', 'ClinicalOperationsLead']) {
      expect(reaches(role), role).toEqual([]);
    }
    expect(reaches('QualityLead')).toEqual(['Patient', 'SafetyCase']);
    expect(reaches('DrugSafetyPhysician')).toEqual(['AdverseEvent', 'DataRecord', 'MedicalInquiry', 'Patient', 'SafetyCase', 'Visit']);
    expect(reaches('ClinicalResearchCoordinator')).toEqual(['AdverseEvent', 'DataQuery', 'DataRecord', 'Patient', 'Visit']);
    expect(reaches('CRODataManager')).toEqual(['DataQuery', 'DataRecord', 'Patient', 'Visit']);
    // A type of personal data a change set adds is reached by nobody until granted it.
    store.load(`${prefixes} ls:Complaint a p:ObjectType ; rdfs:label "Complaint" ; p:inDomain ls:SafetyAndRegulatory ; p:holdsPersonalData true .`, { format: 'text/turtle' });
    expect(accessibleTypes(store, ls('DrugSafetyPhysician')).has(ls('Complaint'))).toBe(false);
  });

  it('leave out every type that holds personal data for a role that reads none', () => {
    const { store } = loadLifeSciences();
    const steward = accessibleTypes(store, `${NS.p}StructureSteward`);
    const personal = select(store, `SELECT ?t WHERE { ?t p:holdsPersonalData true }`).map((r) => r.t);
    expect(personal.length).toBeGreaterThan(0);
    for (const t of personal) expect(steward.has(t)).toBe(false);
    expect(steward.has(`${NS.p}ChangeSet`)).toBe(true);
  });

  it('are only those listed for a role for agents', () => {
    const { store } = loadLifeSciences();
    expect([...accessibleTypes(store, ls('ExternalCROAgent'))].sort()).toEqual(['DataQuery', 'DataRecord', 'Patient', 'Site', 'Study', 'Visit'].map(ls).sort());
  });

  it('are a domain’s types for a role given the domain, including a type added to it later', () => {
    const graph = loadLifeSciences([`${prefixes} ls:Tester a p:Role ; rdfs:label "Tester" ; p:mayAccessDomain ls:SafetyAndRegulatory .`]);
    const inDomain = select(graph.store, `SELECT ?t WHERE { ?t a p:ObjectType ; p:inDomain ls:SafetyAndRegulatory FILTER NOT EXISTS { ?t p:holdsPersonalData true } }`).map((r) => r.t);
    expect([...accessibleTypes(graph.store, ls('Tester'))].sort()).toEqual(inDomain.sort());
    // The shorthand is read against the ontology as it stands, as a change set that adds a type leaves it.
    graph.store.load(`${prefixes} ls:Complaint a p:ObjectType ; rdfs:label "Complaint" ; p:inDomain ls:SafetyAndRegulatory .`, { format: 'text/turtle' });
    expect(accessibleTypes(graph.store, ls('Tester')).has(ls('Complaint'))).toBe(true);
  });
});

describe('the properties a role sees', () => {
  it('leave out sensitive ones unless granted', () => {
    const { store } = loadLifeSciences([`${prefixes} ls:Tester a p:Role ; rdfs:label "Tester" ; p:mayAccessAllTypes true .`]);
    expect([...unseenProperties(store, ls('Tester'))].sort()).toEqual(['assignedArm', 'reporterNote'].map(ls).sort());
    expect(unseenProperties(store, ls('DrugSafetyPhysician')).size).toBe(0);
    expect([...unseenProperties(store, ls('ClinicalDataManager'))]).toEqual([ls('assignedArm')]);
    // The minimum necessary: only the Drug Safety Physician, who alone may unblind, sees a patient's arm.
    expect([...unseenProperties(store, ls('QualityLead'))].sort()).toEqual(['assignedArm', 'reporterNote'].map(ls).sort());
  });

  it('leave out one withheld from the role', () => {
    const { store } = loadLifeSciences([`${prefixes} ls:QualityLead p:mayNotSee ls:batchQuality .`]);
    expect(unseenProperties(store, ls('QualityLead')).has(ls('batchQuality'))).toBe(true);
  });

  it('are what the gateway shows: a new role does not see a reporter’s note until granted it', { timeout: 30_000 }, () => {
    const tester = `${prefixes} ls:Tester a p:Role ; rdfs:label "Tester" ; p:mayAccessAllTypes true ; p:mayAccess ls:SafetyCase . <${NS.d}person-tess> a p:Person ; rdfs:label "Tess" . ${holdingOf(`${NS.d}person-tess`, ls('Tester'))}
      <${NS.d}SC-001> ls:reporterNote "Seen at the week 4 visit." .`;
    const as = { person: `${NS.d}person-tess` };
    expect(withSeed([tester]).read(as, 'SC-001').properties).not.toHaveProperty('note from the reporter');
    expect(withSeed([tester, `${prefixes} ls:Tester p:maySee ls:reporterNote .`]).read(as, 'SC-001').properties).toHaveProperty('note from the reporter', 'Seen at the week 4 visit.');
  });
});

describe('grants stay consistent', () => {
  it('in the life sciences template', () => {
    expect(accessErrors(loadLifeSciences().store)).toEqual([]);
  });

  it('refuse a grant that depends on one the role lacks', () => {
    const { store } = loadLifeSciences([`${prefixes}
      ls:Tester a p:Role ; rdfs:label "Tester" ; p:mayAccess ls:Study ;
        p:mayRun ls:RaiseQuery ; p:mayCreate ls:Site ; p:mayEdit ls:Site ; p:maySee ls:assignedArm, ls:studyTitle .
      ls:Robot a p:Role ; rdfs:label "Robot" ; p:forAgents true ; p:mayAccessDomain ls:Partners .
      ls:Careful a p:Role ; rdfs:label "Careful" ; p:readsNoPersonalData true ; p:mayAccess ls:Patient .
      ls:Unsure a p:Role ; rdfs:label "Unsure" ; p:mayAccess ls:Study ; p:mayNotAccess ls:Study .
      ls:inquiryText p:sensitive true .`]);
    expect(accessErrors(store).sort()).toEqual([
      'Medical Inquiry is titled by question, which is sensitive',
      'Careful reads no personal data, but lists Patient, which holds it',
      'Robot is a role for agents, so it lists each type it reaches, never by a shorthand',
      'Tester is granted assigned arm, but reaches no type that has it',
      'Tester is granted title, which is not sensitive, so every role that reaches it sees it',
      'Tester may create Site, but does not reach it',
      'Tester may edit Site, but does not reach it',
      'Tester may run Raise query, but reaches no type it applies to',
      'Unsure both lists Study and leaves it out',
    ].sort());
  });

  it('or the gateway refuses the ontology', { timeout: 30_000 }, () => {
    expect(() => withSeed([`${prefixes} ls:ClinicalDataManager p:mayNotAccess ls:DataQuery .`])).toThrow(/Clinical Data Manager both lists Data Query and leaves it out/);
  });
});
