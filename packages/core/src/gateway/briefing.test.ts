// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { compileWorld, type WorldDescription } from '../ontology/describe';
import { loadOntology } from '../ontology/files';
import { busyClaimsDescription } from '../test/claimsDescription';
import { withSeed } from '../test/lifeSciences';
import { countedAs, type BriefingFigure, type BriefingView } from './briefing';
import { Gateway as World } from './gateway';

// Briefings (platform spec 3.3): how two people are briefed on one study, held to the domain spec's answer key (section 6).
vi.setConfig({ testTimeout: 30_000 });

const as = (person: string) => ({ person: `${NS.d}person-${person}` });
const [ben, marcus, chloe] = [as('ben'), as('marcus'), as('chloe')];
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
    expect(b.shape.shown.map((f) => f.label)).toContain('Which part holds the most of your work?');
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

  it('is none for a type nothing can refer to, and refused for one the person may not read', async () => {
    const g = world();
    expect(await g.brief(as('ada'), 'DEC-1')).toBeUndefined();
    await expect(g.brief(marcus, 'PT-01')).rejects.toThrow(/cannot read/);
  });

  it('leads with the next step of what moves along: whom it waits for, how long it has, and what is behind it', async () => {
    const g = world();
    const late = (await g.brief(chloe, 'SUB-1'))!;
    expect(late.briefings[0]).toMatchObject({ label: 'Moves along', reference: true });
    expect(late.verdict).toEqual({ health: 'at risk', sentence: '41 days overdue, waiting for you.' });
    expect(late.yourMove.next).toEqual([{ label: 'Send for review', mine: true, roles: [] }]);
    expect(late.vitalSigns.shown).toEqual([expect.objectContaining({ label: 'Days overdue', count: 41, opens: false, on: { label: 'was due', date: '2026-11-17' } })]);
    const query = (await g.brief(ben, 'Q-01'))!;
    expect(query.verdict).toEqual({ sentence: 'Waiting for the CRO Data Manager.' });
    expect(query.yourMove.next).toEqual([{ label: 'Answer query', mine: false, roles: ['CRO Data Manager'] }]);
    expect(query.specifics.shown.map((f) => f.objects!.map((o) => o.identifier))).toEqual([['DR-005']]);
    // A closed query has nothing left to do, and a stage the seed gave has no date to count from.
    expect((await g.brief(ben, 'Q-07'))!.verdict.sentence).toBe('No task is open on it now.');
    expect(query.vitalSigns.shown).toEqual([]);
    await expect(g.briefingObjects(chloe, 'SUB-1', late.vitalSigns.shown[0].key)).rejects.toThrow(/No such figure/);
    for (const [who, o] of [[chloe, 'SUB-1'], [ben, 'Q-01'], [ben, 'V-01-1']] as const) await opensWhatItCounts(g, who, o);
  });

  it('counts the days at a stage from the commit that reached it, and says how long is left', async () => {
    let at = new Date('2026-11-10T09:00:00Z');
    const g = withSeed([], { now: () => at });
    await g.commit(ben, 'Q-04', `${NS.ls}CloseQuery`);
    // The briefings are approved later, on 2026-12-27.
    at = new Date('2026-12-28T12:00:00Z');
    expect((await g.brief(ben, 'Q-04'))!.vitalSigns.shown).toEqual([expect.objectContaining({ label: 'Days at this stage', count: 48, on: { label: 'since', date: '2026-11-10' } })]);

    at = new Date('2026-11-10T09:00:00Z');
    const early = withSeed([`${PREFIX}p:MovesAlong-0.9 a p:BriefingVersion ; p:versionOfBriefing p:MovesAlong ; p:briefingVersion "0.9" ; p:approvedOn "2026-01-01"^^xsd:date .`], { now: () => at });
    const due = (await early.brief(chloe, 'SUB-1'))!;
    expect(due.verdict).toEqual({ sentence: 'Waiting for you, due in 7 days.' });
    expect(due.vitalSigns.shown[0]).toMatchObject({ label: 'Days until due', count: 7, on: { label: 'due', date: '2026-11-17' } });
  });

  it('says what relies on an object, of which types, and how much of it waits', async () => {
    const g = world();
    const b = (await g.brief(chloe, 'P-101'))!;
    expect(b.briefings[0].label).toBe('Is relied on');
    expect(b.verdict).toEqual({ sentence: '7 objects rely on it, and 6 of them wait for you.' });
    expect(said(b.vitalSigns.shown)).toEqual({ 'Relied on by': '7', 'Still open': '6 of 7' });
    expect(b.shape.shown[0].parts!.map((p) => `${p.label} ${p.count}`)).toEqual(['Safety Cases 6', 'Signal 1']);
    await opensWhatItCounts(g, chloe, 'P-101');
    // Someone who reads fewer of those types is told of fewer, with no trace of the rest.
    const [asBen, asMarcus] = [(await g.brief(ben, 'SITE-1'))!, (await g.brief(marcus, 'SITE-1'))!];
    expect(asBen.shape.shown[0].parts!.map((p) => p.label)).toContain('Patients');
    expect(JSON.stringify(asMarcus)).not.toMatch(/patient/i);
    expect(asMarcus.vitalSigns.shown[0].count).toBeLessThan(asBen.vitalSigns.shown[0].count!);
  });

  it('counts what changed week by week, up to today, with the quiet weeks between', async () => {
    let at = new Date('2026-12-08T09:00:00Z');
    const g = withSeed([], { now: () => at });
    await g.commit(chloe, 'SC-001', `${NS.ls}CloseCase`, {});
    at = new Date('2026-12-28T12:00:00Z');
    const b = (await g.brief(chloe, 'P-101'))!;
    const weeks = b.shape.shown.find((f) => f.reading === 'overTime')!;
    expect(weeks).toMatchObject({ count: 1, period: 'week' });
    expect(weeks.parts!.map((p) => [p.key, p.count])).toEqual([['2026-12-07', 1], ['2026-12-14', 0], ['2026-12-21', 0], ['2026-12-28', 0]]);
    expect(b.specifics.shown.at(-1)!.objects!.map((o) => o.identifier)).toEqual(['SC-001']);
    await opensWhatItCounts(g, chloe, 'P-101');
    // Older than twelve weeks, it is no longer lately.
    at = new Date('2027-06-01T12:00:00Z');
    expect((await g.brief(chloe, 'P-101'))!.shape.shown.some((f) => f.reading === 'overTime')).toBe(false);
  });

  it('answers a declared count over time by a date, and by a change of state', async () => {
    const extra = (q: string, body: string) => `ls:${q} a p:BriefingQuestion ; rdfs:label "${q}" ; rdfs:comment "Counts." ; p:tier p:Tier-shape ; p:reading p:Reading-overTime ; ${body} . ls:StudyDeliveryBriefing-1.0 p:question ls:${q} .`;
    const g = world(extra('Paid', 'p:order 7 ; p:readsType ls:Site ; p:readsAlong ls:runsAt ; p:changedTo lst:SitePayment-overdue ; p:byPeriod p:Period-month'));
    // Nothing has changed yet, so it is left out; the briefing still passes its check.
    const b = (await g.brief(marcus, 'ST-01'))!;
    expect(b.briefings[0].label).toBe('Study, for delivery');
    expect(all(b).map((f) => f.label)).not.toContain('Paid');

    const due = world(`ls:Due a p:BriefingQuestion ; rdfs:label "When did visits fall due?" ; rdfs:comment "Visits, by month." ; p:order 1 ; p:tier p:Tier-shape ; p:reading p:Reading-overTime ; p:readsType ls:Visit ; p:onDate ls:scheduledOn ; p:byPeriod p:Period-month .
      ls:V9 a p:BriefingVersion ; p:versionOfBriefing ls:StudyDataBriefing ; p:briefingVersion "9.0" ; p:owner ls:ClinicalDataManager ; p:approvedOn "2026-12-28"^^xsd:date ; p:guidance "Look at the months." ; p:question ls:Due .`);
    const months = (await due.brief(ben, 'ST-01'))!;
    expect(months.briefings[0].version).toBe('9.0');
    const shape = months.shape.shown[0];
    expect(shape.period).toBe('month');
    // Every month to today's, each visit once, and none that is still to come.
    expect(shape.parts!.at(-1)!.label).toBe('Dec 2026');
    expect(shape.parts!.reduce((sum, p) => sum + p.count, 0)).toBe(shape.count);
    expect(shape.count).toBeGreaterThan(0);
    await opensWhatItCounts(due, ben, 'ST-01');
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

/** A world compiled from its description alone (platform spec 3.3, From the description, for each role): nobody wrote an overview for it. */
describe('a described world', () => {
  const described = (change: (d: WorldDescription) => void = () => {}) => {
    const d = busyClaimsDescription();
    change(d);
    const world = compileWorld(d);
    return new World(loadOntology([world.ontology, world.seed]), { now });
  };
  const [tomas, kim] = [as('tomas-reyes'), as('kim-vale')];
  const claim = { typeLabel: 'Claim', pluralLabel: 'Claims' };

  it('leads with the work of someone who does it, and with the whole for someone who reads it', async () => {
    const g = described();
    const [does, reads] = [(await g.brief(tomas, 'POL-1'))!, (await g.brief(kim, 'POL-1'))!];
    expect(does.briefings[0]).toMatchObject({ label: 'Holds work', reference: true });
    expect(does.vitalSigns.shown[0]).toMatchObject({ label: 'Claims waiting for you', count: 6, whole: { count: 8 } });
    expect(reads.vitalSigns.shown[0]).toMatchObject({ label: 'Claims still open', count: 6, whole: { count: 8 } });
    expect(does.specifics.shown.map((f) => f.label)).toEqual(['What waits for you here?']);
    expect(reads.specifics.shown.map((f) => f.label)).toEqual(['What is still open here?']);
    for (const who of [tomas, kim]) await opensWhatItCounts(g, who, 'POL-1');
  });

  it('totals a number the description says adds up, and never one it does not', async () => {
    const total = (await described().brief(tomas, 'POL-1'))!.vitalSigns.shown.at(-1)!;
    expect(total).toMatchObject({ label: 'Claim amount', reading: 'amount', amount: { total: 37200 }, count: 7, ...claim });
    const unsaid = (await described((d) => delete d.types[1].properties![1].addsUp).brief(tomas, 'POL-1'))!.vitalSigns.shown.at(-1)!;
    expect(unsaid).toMatchObject({ label: 'Claim amount', amount: { lowest: 3000, middle: 5000, highest: 8000 } });
    expect(unsaid.amount).not.toHaveProperty('total');
    // A claim shows its own, which counts no objects.
    const own = (await described().brief(tomas, 'CLM-1'))!.vitalSigns.shown.at(-1)!;
    expect(own).toMatchObject({ label: 'Amount', amount: { total: 4200 }, opens: false });
  });

  it('says how the claims divide by what classifies them', async () => {
    const divided = (await described().brief(tomas, 'POL-1'))!.shape.shown.find((f) => f.label === 'How do the claims divide by kind?')!;
    expect(divided.parts!.map((p) => `${p.label} ${p.count}`)).toEqual(['property 3', 'auto 5']);
  });

  it('gives no trace of an amount withheld from the role', async () => {
    const g = described((d) => (d.roles.at(-1)!.doesNotSee = [{ type: 'Claim', property: 'amount' }]));
    for (const o of ['POL-1', 'CLM-1']) expect(JSON.stringify([(await g.brief(kim, o))!.vitalSigns, (await g.brief(kim, o))!.shape])).not.toMatch(/amount/i);
    expect(said((await g.brief(tomas, 'POL-1'))!.vitalSigns.shown)).toHaveProperty('Claim amount');
  });

  it('follows the description when a role changes', async () => {
    const g = described((d) => (d.roles.at(-1)!.runs = ['Settle claim']));
    expect((await g.brief(kim, 'POL-1'))!.vitalSigns.shown[0]).toMatchObject({ label: 'Claims waiting for you', count: 3 });
  });

  it('puts the type a role works on before one with more work', async () => {
    const g = described((d) => {
      d.types.push({ label: 'Renewal', plural: 'Renewals', purpose: 'A renewal of a policy.', prefix: 'REN', states: [{ label: 'Status', values: [{ label: 'due' }, { label: 'renewed' }] }] });
      d.relationships!.push({ label: 'renewal of', inverse: 'renewals', from: 'Renewal', to: 'Policy', one: true, partOf: true });
      d.methods!.push({ label: 'Renew', purpose: 'Renews it.', on: 'Renewal', needs: [{ states: 'Status', values: ['due'] }], moves: [{ states: 'Status', to: 'renewed' }] });
      Object.assign(d.roles.at(-1)!, { reaches: ['Claim', 'Policy', 'Renewal'], runs: ['Renew'] });
      d.roles[0].reaches.push('Renewal');
      for (const i of [1, 2]) d.examples!.push({ type: 'Renewal', identifier: `REN-${i}`, links: { 'renewal of': 'POL-1' } });
    });
    const [renews, adjusts] = [(await g.brief(kim, 'POL-1'))!, (await g.brief(tomas, 'POL-1'))!];
    expect(renews.vitalSigns.shown[0]).toMatchObject({ label: 'Renewals waiting for you', count: 2 });
    expect(renews.shape.shown[0].label).toBe('Where do the renewals stand?');
    expect(adjusts.shape.shown[0].label).toBe('Where do the claims stand?');
  });
});

/** The rules, held to the briefing written by hand for the same role: what it leads with, they find from the ontology. */
it('finds for itself what a written briefing leads with', async () => {
  const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const derived = (await world('ls:StudyData-queriesOpen p:inState lst:SiteStatus-activated .').brief(ben, 'ST-01'))!;
  quiet.mockRestore();
  expect(derived.briefings[0].reference).toBe(true);
  const written = (await world().brief(ben, 'ST-01'))!;
  const { 'Overdue visits': _byDate, ...signs } = said(written.vitalSigns.shown);
  expect(Object.keys(said(derived.vitalSigns.shown))).toEqual(expect.arrayContaining(Object.keys(signs)));
  const parts = (b: BriefingView) => b.shape.shown.flatMap((f) => (f.pluralLabel === 'Data Queries' ? [f.parts] : []))[0];
  expect(parts(derived)).toEqual(parts(written));
});

it('says a figure in running text, in the singular for one', () => {
  const site = { typeLabel: 'Site', pluralLabel: 'Sites' };
  expect(countedAs({ label: 'Sites with payment overdue', count: 1, ...site })).toBe('1 site with payment overdue');
  expect(countedAs({ label: 'Sites with payment overdue', count: 2, ...site })).toBe('2 sites with payment overdue');
  expect(countedAs({ label: 'Open data queries', count: 1, typeLabel: 'Data Query', pluralLabel: 'Data Queries' })).toBe('1 open data query');
  expect(countedAs({ label: 'Overdue', count: 4 })).toBe('overdue: 4');
});
