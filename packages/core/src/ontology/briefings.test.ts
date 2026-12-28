import { parse, type Quad } from 'oxigraph';
import { describe, expect, it } from 'vitest';
import { loadLifeSciences } from '../test/lifeSciences';
import { briefingErrors, briefingsFor, referenceFor } from './briefings';
import { relationshipEnds, type RelationshipEndDescription } from './ends';
import { NS } from './ontology';

// Declaring and choosing briefings (platform spec 3.3, Briefings).
const PREFIX = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix lst: <${NS.lst}> . @prefix rdfs: <${NS.rdfs}> . @prefix sh: <${NS.sh}> . @prefix xsd: <${NS.xsd}> .\n`;
const { store } = loadLifeSciences();
const cache = new Map<string, RelationshipEndDescription[]>();
const ends = (type: string) => cache.get(type) ?? cache.set(type, relationshipEnds(store, type)).get(type)!;
let added: Quad[] = [];
/** One world at a time: making one takes away what the last one added. */
function world(turtle = '') {
  for (const q of added) store.delete(q);
  added = parse(PREFIX + turtle, { format: 'text/turtle' }).filter((q) => !store.has(q));
  for (const q of added) store.add(q);
}
const errors = (turtle: string) => (world(turtle), briefingErrors(store, ends));
const chosen = (role: string, today = '2027-06-01') => briefingsFor(store, ends, `${NS.ls}Study`, [`${NS.ls}${role}`], today)[0];

const question = (body: string) => `ls:Q a p:BriefingQuestion ; rdfs:label "Asked" ; rdfs:comment "What it counts." ; p:order 9 ; ${body} . ls:StudyDeliveryBriefing-1.0 p:question ls:Q .`;
const LIST = 'p:tier p:Tier-specifics ; p:reading p:Reading-list ;';
const version = (n: string, more: string) => `ls:V${n.replace('.', '-')} a p:BriefingVersion ; p:versionOfBriefing ls:StudyDeliveryBriefing ; p:briefingVersion "${n}" ; p:owner ls:ClinicalDataManager ; p:guidance "Say." ; p:question ls:StudyDelivery-assignments ${more} .`;

describe('the briefings a world declares', () => {
  it('pass their check in the template', () => expect(errors('')).toEqual([]));

  it.each([
    ['a type its role may not read', `${LIST} p:readsType ls:Patient`, /reads patients, which the Clinical Operations Lead may not/],
    ['a metric over one it may not', 'p:tier p:Tier-vitalSigns ; p:reading p:Reading-metric ; p:readsMetric ls:Metric-OpenDataQueries', /which the Clinical Operations Lead may not/],
    ['a path the ontology does not have', `${LIST} p:readsType ls:Site ; p:readsAlong ls:enrolledAt`, /follows enrolledAt from Study/],
    ['a path that reaches another type', `${LIST} p:readsType ls:Protocol ; p:readsAlong ls:runsAt`, /does not reach protocols/],
    ['a state of another type', `${LIST} p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:inState lst:DataQueryStatus-open`, /is not a state of Site/],
    ['a reading that does not suit its tier', 'p:tier p:Tier-shape ; p:reading p:Reading-count ; p:readsType ls:Site ; p:readsAlong ls:runsAt', /a shape is a share, a spread or a count over time/],
    ['a reading the platform does not have', 'p:tier p:Tier-shape ; p:reading p:Reading-guess ; p:readsType ls:Site ; p:readsAlong ls:runsAt', /no reading the platform has/],
    ['a count over time by neither a change nor a date', 'p:tier p:Tier-shape ; p:reading p:Reading-overTime ; p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:byPeriod p:Period-week', /either changes to a state or a date/],
    ['a count over time with no period', 'p:tier p:Tier-shape ; p:reading p:Reading-overTime ; p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:changedTo lst:SiteStatus-activated', /by week or by month/],
    ['a change to a state of another type', 'p:tier p:Tier-shape ; p:reading p:Reading-overTime ; p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:byPeriod p:Period-week ; p:changedTo lst:DataQueryStatus-open', /is not a state of Site/],
    ['days from a date it does not have', 'p:tier p:Tier-vitalSigns ; p:reading p:Reading-days ; p:onDate ls:dueDate', /is not a date of Study/],
    ['days that reach other objects', 'p:tier p:Tier-vitalSigns ; p:reading p:Reading-days ; p:readsType ls:Site', /own days/],
    ['what its reading does not use', `${LIST} p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:watchAt 3`, /which its reading does not use/],
    ['a term the platform does not know', `${LIST} p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:chart "pie"`, /declares chart/],
  ])('fail for %s', (_what, body, why) => expect(errors(question(body)).join('\n')).toMatch(why));

  it('fail for more than a tier fits, for an owner who does not own the type, and for two of one kind', () => {
    const more = [1, 2].map((i) => `ls:X${i} a p:BriefingQuestion ; rdfs:label "X${i}" ; rdfs:comment "Counts." ; p:order ${i + 5} ; p:tier p:Tier-vitalSigns ; p:reading p:Reading-count ; p:readsType ls:Site ; p:readsAlong ls:runsAt . ls:StudyDeliveryBriefing-1.0 p:question ls:X${i} .`);
    expect(errors(more.join('\n')).join('\n')).toMatch(/5 questions in Vital signs, where at most 4 fit/);
    expect(errors(version('2.0', '').replace('p:owner ls:ClinicalDataManager', 'p:owner ls:ClinicalOperationsLead')).join('\n')).toMatch(/Its owner must own studies: Clinical Data Manager/);
    expect(errors('ls:Second a p:Briefing ; rdfs:label "Second" ; rdfs:comment "Again." ; p:briefs ls:Study ; p:briefingFor ls:ClinicalDataManager ; p:adaptsBriefing p:HoldsWork .').join('\n')).toMatch(/is for the same type and the Clinical Data Manager/);
  });
});

describe('the briefing a person is given', () => {
  it('is their role’s, else the type’s, else the reference', () => {
    world();
    expect(chosen('ClinicalOperationsLead')).toMatchObject({ label: 'Study, for delivery', reference: false });
    expect(chosen('QualityLead')).toMatchObject({ label: 'Holds work', reference: true });
    expect(errors(question('p:tier p:Tier-vitalSigns ; p:reading p:Reading-days ; p:watchAt 30'))).toEqual([]);
    world(`ls:All a p:Briefing ; rdfs:label "Any study" ; rdfs:comment "For all." ; p:briefs ls:Study ; p:adaptsBriefing p:HoldsWork . ${version('1.0', '; p:approvedOn "2027-01-01"^^xsd:date').replace('ls:StudyDeliveryBriefing', 'ls:All')}`);
    expect(chosen('QualityLead')).toMatchObject({ label: 'Any study', reference: false });
    expect(chosen('ClinicalOperationsLead')).toMatchObject({ label: 'Study, for delivery' });
  });

  it('is in its latest approved version, unless the world pins one; a draft is seen by nobody', () => {
    const versions = version('1.9', '; p:approvedOn "2027-01-01"^^xsd:date') + version('1.10', '; p:approvedOn "2027-01-01"^^xsd:date') + version('2.0', '; p:approvedOn "2028-01-01"^^xsd:date') + version('3.0', '');
    world(versions);
    expect(chosen('ClinicalOperationsLead').number).toBe('1.10');
    world(`${versions} <https://w3id.org/pablo-platform/life-sciences> p:pinsBriefing ls:V1-9 .`);
    expect(chosen('ClinicalOperationsLead').number).toBe('1.9');
    world(`${versions} <https://w3id.org/pablo-platform/life-sciences> p:pinsBriefing ls:V3-0 .`);
    expect(chosen('ClinicalOperationsLead')).toMatchObject({ reference: true, refused: { problems: ['Version 3.0 is pinned but not approved yet'] } });
    // Before it is approved, the reference.
    world();
    expect(chosen('ClinicalOperationsLead', '2026-12-01')?.reference ?? 'none').not.toBe(false);
  });

  it('comes from what the ontology says of the type, the same for everyone', () => {
    world();
    expect(['Study', 'DataQuery', 'Site'].map((t) => referenceFor(store, ends, `${NS.ls}${t}`))).toEqual(['HoldsWork', 'MovesAlong', 'IsReliedOn']);
  });
});
