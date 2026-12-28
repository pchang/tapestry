// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { countedAs, type BriefingFigure, type BriefingView } from './briefing';

// Briefings (platform spec 3.3): how two people are briefed on one study, held to the domain spec's answer key (section 6).
vi.setConfig({ testTimeout: 30_000 });

const as = (person: string) => ({ person: `${NS.d}person-${person}` });
const [ben, marcus] = [as('ben'), as('marcus')];
// The seed's week, once the briefings are approved: a year on, so what depends on today's date is asked for apart.
const now = () => new Date('2026-12-28T12:00:00Z');
const PREFIX = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix lst: <${NS.lst}> . @prefix d: <${NS.d}> . @prefix xsd: <${NS.xsd}> . @prefix rdfs: <${NS.rdfs}> .\n`;
const world = (...turtle: string[]) => withSeed(turtle.map((t) => PREFIX + t), { now });
type Gateway = ReturnType<typeof world>;

const all = (b: BriefingView): BriefingFigure[] => [b.vitalSigns, b.shape, b.specifics].flatMap((t) => [...t.shown, ...t.more]);
const said = (figures: BriefingFigure[]) =>
  Object.fromEntries(figures.map((f) => [f.label, [f.count, ...(f.whole ? [`of ${f.whole.count}`] : []), ...(f.health ? [f.health] : []), ...(f.parts ?? []).map((p) => `${p.label} ${p.count}`)].join(' ')]));

/** Every figure, part and kind of work opens exactly what it counts. */
async function opensWhatItCounts(g: Gateway, person: { person: string }, object: string) {
  const b = (await g.brief(person, object))!;
  const open = async (key: string, part?: string) => (await g.briefingObjects(person, object, key, part)).objects.length;
  for (const w of [...b.yourMove.mine, ...b.yourMove.held]) expect(await open(w.key), w.key).toBe(w.count);
  for (const f of all(b).filter((x) => x.opens)) {
    expect(await open(f.key), f.label).toBe(f.count);
    for (const p of f.parts ?? []) expect(await open(f.key, p.key), `${f.label} ${p.label}`).toBe(p.count);
  }
}

describe('the study, briefed for the Clinical Data Manager', () => {
  it('matches the answer key', async () => {
    const b = (await world().brief(ben, 'ST-01'))!;
    expect(b.briefings).toEqual([{ label: 'Study, for clean data', version: '1.0', reference: false, adapts: 'Holds work', role: 'Clinical Data Manager' }]);
    const { 'Overdue visits': _byDate, ...signs } = said(b.vitalSigns.shown);
    expect(signs).toEqual({ 'Open data queries': '3 watch', 'Data records awaiting verification': '14 watch', 'Adverse events awaiting reconciliation': '2 watch' });
    expect(said(b.shape.shown)).toEqual({
      'How far is enrollment?': '10 of 240',
      'Where is the unverified data?': '14 SITE-1 6 SITE-2 5 SITE-3 3',
      'How are the queries moving?': '8 open 3 answered 3 closed 2',
    });
    expect(b.specifics.shown.map((f) => f.objects!.map((o) => o.identifier))).toEqual([['Q-01', 'Q-02', 'Q-03']]);
    expect(b.verdict).toEqual({ health: 'at risk', sentence: '10 overdue visits.' });
  });

  it('says what waits for the person, and for whom the rest waits, once each', async () => {
    const { mine, held } = (await world().brief(ben, 'ST-01'))!.yourMove;
    expect(mine.map((w) => w.label)).toEqual(expect.arrayContaining(['Close query', 'Reconcile adverse event']));
    expect(held.map((h) => h.role)).toEqual(expect.arrayContaining(['Clinical Research Associate', 'Clinical Research Coordinator']));
    expect(new Set(held.map((h) => h.key)).size).toBe(held.length);
    // What nobody may move comes last.
    expect(held.findIndex((h) => !h.role)).toBe(held.length - 1);
  });

  it('opens exactly what each figure counts, and nothing by a name it does not have', async () => {
    const g = world();
    await opensWhatItCounts(g, ben, 'ST-01');
    await expect(g.briefingObjects(ben, 'ST-01', 'StudyData-nothing')).rejects.toThrow(/No such figure/);
    await expect(g.briefingObjects(ben, 'ST-01', 'StudyData-queriesByStatus', 'nothing')).rejects.toThrow(/No such figure/);
  });

  it('records the personal data it counts as one read that names each object', async () => {
    const g = world();
    await g.brief(ben, 'ST-01');
    const reads = g.reads();
    expect(new Set(reads.map((r) => r.at)).size).toBe(1);
    const read = new Set(reads.map((r) => r.object));
    expect(read.size).toBe(reads.length);
    expect(read).toContain(g.resolve('PT-01'));
    expect(read).not.toContain(g.resolve('SITE-1'));
    // Counting nothing personal reads nothing.
    const other = world();
    await other.brief(marcus, 'ST-01');
    expect(other.reads()).toEqual([]);
  });
});

describe('the study, briefed for the Clinical Operations Lead', () => {
  it('matches the answer key, with enrollment as last reported', async () => {
    const b = (await world().brief(marcus, 'ST-01'))!;
    expect(b.verdict).toEqual({ health: 'watch', sentence: '1 site with payment overdue.' });
    expect(said(b.vitalSigns.shown)).toEqual({ 'Sites activated': '3 of 3', 'Sites with payment overdue': '1 watch', Assignments: '3' });
    expect(said(b.shape.shown)).toEqual({ 'How far is enrollment?': '10 of 240', 'How are the sites paid?': '3 current 2 overdue 1' });
    expect(b.shape.shown[0]).toMatchObject({ asOf: '2026-11-09', opens: false });
    expect(b.specifics.shown.map((f) => f.objects!.map((o) => o.identifier))).toEqual([['SITE-3'], ['SSC-4']]);
  });

  it('counts nothing the role may not read, and refuses the other briefing’s figures and a recorded number’s objects', async () => {
    const g = world();
    const b = (await g.brief(marcus, 'ST-01'))!;
    expect(all(b).map((f) => f.pluralLabel).filter(Boolean)).not.toEqual(expect.arrayContaining([expect.stringMatching(/Patient|Visit|Data|Adverse/)]));
    expect(JSON.stringify(b)).not.toMatch(/PT-|Q-0|AE-|DR-/);
    await expect(g.briefingObjects(marcus, 'ST-01', 'StudyData-enrollment')).rejects.toThrow(/No such figure/);
    await expect(g.briefingObjects(marcus, 'ST-01', 'StudyDelivery-enrollment')).rejects.toThrow(/No such figure/);
    await opensWhatItCounts(g, marcus, 'ST-01');
  });

  it('follows what the Clinical Data Manager reports, which only that role may', async () => {
    const g = world();
    const report = `${NS.ls}ReportEnrollment`;
    await expect(g.commit(marcus, 'ST-01', report, { patients: '99', asOf: '2026-12-20' })).rejects.toThrow();
    await expect(g.commit(ben, 'ST-01', report, { patients: '-1', asOf: '2026-12-20' })).rejects.toThrow(/zero or more/);
    await g.commit(ben, 'ST-01', report, { patients: '11', asOf: '2026-12-20' });
    expect((await g.brief(marcus, 'ST-01'))!.shape.shown[0]).toMatchObject({ count: 11, asOf: '2026-12-20', whole: { count: 240 } });
    // The Clinical Data Manager still counts the patients themselves.
    expect((await g.brief(ben, 'ST-01'))!.shape.shown[0].count).toBe(10);
  });
});

describe('any briefing', () => {
  it('uses the reference where a briefing fails its check, and tells only its owner why', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const g = world('ls:StudyDelivery-sitesOwed p:inState lst:PatientEnrollment-randomized . ls:StudyData-queriesOpen p:inState lst:SiteStatus-activated .');
    expect(quiet).toHaveBeenCalledWith(expect.stringMatching(/Study, for delivery 1\.0/));
    quiet.mockRestore();
    const [b, m] = [(await g.brief(ben, 'ST-01'))!, (await g.brief(marcus, 'ST-01'))!];
    expect([b, m].map((x) => x.briefings.map((y) => y.label))).toEqual([['Holds work'], ['Holds work']]);
    expect(b.refused).toEqual([{ label: 'Study, for clean data, version 1.0', problems: [expect.stringMatching(/not a state of Data Query/)] }]);
    expect(m.refused).toBeUndefined();
    // The reference still answers from what the study contains.
    expect(said(b.vitalSigns.shown)).toMatchObject({ 'Open data queries': '3' });
    expect(b.shape.shown.map((f) => f.label)).toContain('Which part holds the most work?');
    await opensWhatItCounts(g, ben, 'ST-01');
  });

  it('gives a person with two roles both briefings, tier by tier, the rest past a tier’s limit', async () => {
    const g = world('d:Holding-900 a p:Holding ; p:identifier "Holding-900" ; p:holder d:person-ben ; p:holds ls:ClinicalOperationsLead ; p:heldFrom "2026-01-05"^^xsd:date ; p:grantReason "Covering" ; p:holdingStatus p:HoldingStatus-granted .');
    const b = (await g.brief(ben, 'ST-01'))!;
    expect(b.briefings.map((x) => x.label).sort()).toEqual(['Study, for clean data', 'Study, for delivery']);
    expect(b.vitalSigns.shown).toHaveLength(4);
    expect(b.vitalSigns.more).toHaveLength(3);
    expect(b.shape.shown).toHaveLength(3);
    expect(new Set(all(b).map((f) => f.key)).size).toBe(all(b).length);
    // A sign past the limit still counts for the verdict's health.
    expect(b.verdict.health).toBe('at risk');
  });

  it('covers only what a scoped person reaches, and says so', async () => {
    const g = world();
    // The site's coordinator reaches its patients, not the study's.
    const sam = as('sam');
    const patients = g.find(sam, `${NS.ls}Patient`);
    const b = (await g.brief(sam, 'ST-01'))!;
    expect(b.scoped).toBe(true);
    expect((await g.brief(ben, 'ST-01'))!.scoped).toBeUndefined();
    const reached = new Set(patients.map((p) => p.iri));
    for (const f of all(b).filter((x) => x.pluralLabel === 'Patients')) for (const o of (await g.briefingObjects(sam, 'ST-01', f.key)).objects) expect(reached).toContain(o.iri);
    await opensWhatItCounts(g, sam, 'ST-01');
  });

  it('is none for a type whose reference briefing is not built, and refused for one the person may not read', async () => {
    const g = world();
    expect(await g.brief(ben, 'Q-01')).toBeUndefined();
    await expect(g.brief(marcus, 'PT-01')).rejects.toThrow(/cannot read/);
  });

  it('answers within the target', async () => {
    const g = world();
    await g.brief(ben, 'ST-01');
    const start = performance.now();
    await g.brief(ben, 'ST-01');
    // The target is 500 ms (platform spec section 7); a test machine under load is given twice that.
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

it('says a figure in running text, in the singular for one', () => {
  const site = { typeLabel: 'Site', pluralLabel: 'Sites' };
  expect(countedAs({ label: 'Sites with payment overdue', count: 1, ...site })).toBe('1 site with payment overdue');
  expect(countedAs({ label: 'Sites with payment overdue', count: 2, ...site })).toBe('2 sites with payment overdue');
  expect(countedAs({ label: 'Open data queries', count: 1, typeLabel: 'Data Query', pluralLabel: 'Data Queries' })).toBe('1 open data query');
  expect(countedAs({ label: 'Overdue', count: 4 })).toBe('overdue: 4');
});
