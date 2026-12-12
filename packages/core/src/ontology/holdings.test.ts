// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLifeSciences, SEED_FILE } from '../test/lifeSciences';
import { accessErrors } from './access';
import { Effective, holdingsOf, variantKey } from './holdings';
import { NS } from './ontology';

// Variants and many hats (platform spec 3.3): a variant is a role and a difference, identified by the difference; a
// person acts with all their holdings at once, each permission within its own holding's limits.

const ls = (name: string) => `${NS.ls}${name}`;
const d = (name: string) => `${NS.d}${name}`;
const prefixes = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix d: <${NS.d}> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .`;
/** The ontology with the seed graph's people and holdings, and any Turtle given. */
const seeded = (extra: string[] = []) => loadLifeSciences([readFileSync(SEED_FILE, 'utf8'), ...extra]).store;

describe('a variant', () => {
  it('is its role, less what it removes and with what it adds', () => {
    const store = seeded();
    const [dev] = holdingsOf(store, d('person-dev'));
    const [chloe] = holdingsOf(store, d('person-chloe'));
    expect(dev).toMatchObject({ iri: d('variant-dsp-no-unblinding'), variant: d('variant-dsp-no-unblinding') });
    expect(dev.permissions.run.has(ls('UnblindPatient'))).toBe(false);
    expect(chloe.permissions.run.has(ls('UnblindPatient'))).toBe(true);
    expect([...chloe.permissions.run].filter((m) => !dev.permissions.run.has(m))).toEqual([ls('UnblindPatient')]);
    expect(dev.permissions.access).toEqual(chloe.permissions.access);
  });

  it('is identified by its difference, however it is written', () => {
    const store = loadLifeSciences([`${prefixes}
      d:one a p:Variant ; rdfs:label "One" ; p:variantOf ls:QualityLead ; p:adds [ p:mayRun ls:Triage ] , [ p:mayAccess ls:AdverseEvent ] .
      d:two a p:Variant ; rdfs:label "Two" ; p:variantOf ls:QualityLead ; p:adds [ p:mayAccess ls:AdverseEvent ; p:mayRun ls:Triage ] .`]).store;
    expect(variantKey(store, d('one'))).toBe(variantKey(store, d('two')));
    expect(accessErrors(store)).toContain('One and Two are the same variant of Quality Lead: a variant is identified by its difference');
  });

  it('must change something, adding only what its role lacks and removing only what it grants, by name', () => {
    const store = loadLifeSciences([`${prefixes}
      d:same a p:Variant ; rdfs:label "Same" ; p:variantOf ls:QualityLead .
      d:twice a p:Variant ; rdfs:label "Twice" ; p:variantOf ls:QualityLead ; p:adds [ p:mayAccess ls:Batch ] ; p:removes [ p:mayRun ls:Triage ] .
      d:wide a p:Variant ; rdfs:label "Wide" ; p:variantOf ls:QualityLead ; p:adds [ p:mayAccessAllTypes true ] .
      d:orphan a p:Variant ; rdfs:label "Orphan" .
      d:loose a p:Variant ; rdfs:label "Loose" ; p:variantOf ls:QualityLead ; p:adds [ p:mayRun ls:RaiseQuery ] .
      d:private a p:Variant ; rdfs:label "Private" ; p:variantOf p:StructureSteward ; p:adds [ p:mayAccess ls:Patient ] .`]).store;
    expect(accessErrors(store).sort()).toEqual([
      'Loose may run Raise query, but reaches no type it applies to',
      'Orphan is a variant of no role',
      'Private adds Patient, which holds personal data, to Structure Steward, which reads none',
      'Same changes nothing in Quality Lead, so it is the role itself',
      'Twice adds what Quality Lead already grants: may access Batch',
      'Twice removes what Quality Lead does not grant: may run Triage',
      'Wide changes nothing in Quality Lead, so it is the role itself',
      'Wide writes its difference with a shorthand; a variant names each type it adds or removes',
    ].sort());
  });
});

describe('many hats', () => {
  it('act together: the union of every holding', () => {
    const store = seeded();
    const rosa = Effective.of(store, d('person-rosa'));
    expect(rosa.roles()).toEqual([ls('ClinicalScientist'), ls('MedicalWriter')]);
    // A Clinical Scientist creates study concepts; a Medical Writer creates contributions. Rosa does both.
    expect(rosa.creating(ls('StudyConcept')).map((h) => h.iri)).toEqual([ls('ClinicalScientist')]);
    expect(rosa.creating(ls('Contribution')).map((h) => h.iri)).toEqual([ls('MedicalWriter')]);
    // Both may create protocols; the capacity recorded names both.
    expect(rosa.creating(ls('Protocol')).map((h) => h.iri)).toEqual([ls('ClinicalScientist'), ls('MedicalWriter')]);
  });

  it('keep each holding’s scope: a scoped role’s permissions never apply outside the person’s assignments', () => {
    const store = seeded([`${prefixes} d:person-sam p:actsAs ls:QualityLead .`]);
    const sam = Effective.of(store, d('person-sam'));
    // Sam is a site coordinator (scoped) and now a Quality Lead (not scoped): patients are reached everywhere through the
    // Quality Lead, but recording data on a patient's visit stays the coordinator's, within Sam's sites.
    expect(sam.reaches(ls('Patient'), false)).toBe(true);
    expect(sam.scopedOnly(ls('Visit'))).toBe(true);
    expect(sam.running(ls('Consent'), ls('Patient'), true).map((h) => h.iri)).toEqual([ls('ClinicalResearchCoordinator')]);
    expect(sam.running(ls('Consent'), ls('Patient'), false)).toEqual([]);
  });

  it('hide a property only when every holding that applies leaves it unseen', () => {
    const store = seeded([`${prefixes} d:person-elena p:actsAs ls:DrugSafetyPhysician .`]);
    const elena = Effective.of(store, d('person-elena'));
    expect(holdingsOf(store, d('person-elena')).find((h) => h.role === ls('QualityLead'))?.unseen.has(ls('assignedArm'))).toBe(true);
    expect(elena.hidden(true, ls('Patient')).has(ls('assignedArm'))).toBe(false);
    expect(Effective.of(store, d('person-ben')).hidden(true, ls('Patient')).has(ls('assignedArm'))).toBe(true);
  });
});
