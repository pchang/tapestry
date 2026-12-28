import type * as oxigraph from 'oxigraph';
import { accessibleTypes, unseenProperties } from './access';
import { relationshipEnds, typeLabels, type RelationshipEndDescription } from './ends';
import { ask, listMembers, NS, select } from './ontology';

/**
 * Briefings (platform spec 3.3, Briefings): which questions an object's overview answers for a kind of person. A world's
 * briefing is data, in versions; the platform's reference briefings are chosen by what the ontology says of the type.
 * Unlike a practice, a briefing that does not pass its check never stops anything: the reference is used in its place.
 */

export type BriefingTier = 'vitalSigns' | 'shape' | 'specifics';
export type BriefingReading = 'metric' | 'count' | 'share' | 'spread' | 'overTime' | 'days' | 'list';
export type BriefingPeriod = 'week' | 'month';

/** The most questions a tier shows at once (platform spec 3.3, From general to specific). */
export const TIER_LIMIT: Record<BriefingTier, number> = { vitalSigns: 4, shape: 3, specifics: Infinity };
const TIERS: BriefingTier[] = ['vitalSigns', 'shape', 'specifics'];

/** A path through the ontology, checked: its steps, and every type it goes through. */
export interface BriefingPath {
  /** Each step as SPARQL follows it. Taken one at a time, so an object on the way that does not exist for someone ends it. */
  steps: string[];
  /** The object types passed and reached, in order, each step's together. */
  types: string[];
  /** The types reached, or, when the path ends in a property, the types that hold it. */
  ends: string[];
  /** The property the path ends in, when it does not end at objects. */
  property?: string;
}

/** A question a briefing answers, its paths resolved against the ontology. */
export interface BriefingQuestion {
  /** Names the question within its object's overview, the same from one reading to the next. */
  key: string;
  tier: BriefingTier;
  label: string;
  /** What its figure counts. */
  comment: string;
  /** Why the briefing's role needs it, where whoever wrote it said. */
  why?: string;
  reading: BriefingReading;
  /** The type of the objects reached. Absent when a share starts from a recorded number. */
  type?: string;
  metric?: string;
  /** The way to the objects. Absent for the objects contained in this one, however deep. */
  along?: BriefingPath;
  states: string[];
  pastDue?: string;
  number?: { property: string; asOf?: string };
  outOf?: BriefingPath;
  spreadBy?: BriefingPath;
  /** For Over time: the states whose reaching is counted, unless it counts by a date. */
  changedTo?: string[];
  /** For Over time, the date of the objects reached; for Days, the object's own. */
  onDate?: string;
  period?: BriefingPeriod;
  watchAt?: string;
  riskAt?: string;
  moreIsBetter?: string;
}

/** The version of a briefing in use, with its questions; a reference briefing's are the gateway's to work out. */
export interface BriefingInForce {
  briefing: string;
  label: string;
  version: string;
  number: string;
  reference: boolean;
  /** The reference briefing it adapts, or is. */
  adapts: string;
  /** The person's role it was chosen for, or none when it is for everyone. */
  role?: string;
  /** Every role of the person's it is given for. */
  roles?: string[];
  questions: BriefingQuestion[];
  /** A more specific briefing that could not be used here, with why, for whoever holds its owner's role. */
  refused?: { label: string; owner?: string; problems: string[] };
}

/** The platform's reference briefings, and the type of object each is for (platform spec 3.3, Reference briefings). */
export type Reference = 'HoldsWork' | 'MovesAlong' | 'IsReliedOn';
const BRIEFING_TERMS = [`${NS.rdf}type`, `${NS.rdfs}label`, `${NS.rdfs}comment`, ...['briefs', 'briefingFor', 'adaptsBriefing'].map((t) => `${NS.p}${t}`)];
const VERSION_TERMS = [`${NS.rdf}type`, ...['versionOfBriefing', 'briefingVersion', 'owner', 'approvedOn', 'guidance', 'question'].map((t) => `${NS.p}${t}`)];
const QUESTION_TERMS = [
  `${NS.rdf}type`, `${NS.rdfs}label`, `${NS.rdfs}comment`,
  ...['whyAsked', 'tier', 'order', 'reading', 'readsMetric', 'readsType', 'readsAlong', 'readsNumber', 'numberAsOf', 'outOf', 'spreadBy', 'inState', 'pastDue', 'changedTo', 'onDate', 'byPeriod', 'watchAt', 'riskAt', 'moreIsBetter'].map((t) => `${NS.p}${t}`),
];

const local = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
const labelOf = (store: oxigraph.Store, iri: string) => select(store, `SELECT ?l WHERE { { <${iri}> rdfs:label ?l } UNION { <${iri}> skos:prefLabel ?l } } LIMIT 1`)[0]?.l ?? local(iri);
const values = (store: oxigraph.Store, subject: string, property: string) => select(store, `SELECT ?v WHERE { <${subject}> p:${property} ?v } ORDER BY ?v`).map((r) => r.v);

type Ends = (type: string) => RelationshipEndDescription[];

/** Answers a question about the ontology once for each thing asked, while one check runs: the ontology does not change under it. */
function once<T>(find: (of: string) => T): (of: string) => T {
  const found = new Map<string, T>();
  return (of) => {
    if (!found.has(of)) found.set(of, find(of));
    return found.get(of)!;
  };
}

/** What a check reads of the ontology over and over. */
interface Reader {
  ends: Ends;
  access(role: string): { reached: Set<string>; unseen: Set<string> };
}
const readerOf = (store: oxigraph.Store, ends: Ends): Reader => ({
  ends: once(ends),
  access: once((role) => ({ reached: new Set(accessibleTypes(store, role)), unseen: new Set(unseenProperties(store, role)) })),
});

/** The types contained in a type, however deep, nearest first, each with the types passed on the shortest way to it. */
export function containedTypes(ends: Ends, from: string, readable: (type: string) => boolean = () => true): Map<string, string[]> {
  const ways = new Map<string, string[]>();
  let frontier: string[][] = [[from]];
  while (frontier.length) {
    const next: string[][] = [];
    for (const way of frontier) {
      for (const end of ends(way.at(-1)!)) {
        if (end.kind !== 'contains' || end.type === from || ways.has(end.type) || !readable(end.type)) continue;
        ways.set(end.type, [...way, end.type]);
        next.push([...way, end.type]);
      }
    }
    frontier = next;
  }
  return ways;
}

/** The dimension a type's methods move, its lifecycle: the first that is not chosen when an object is created. */
export const lifecycleDimension = (store: oxigraph.Store, type: string): string | undefined =>
  select(store, `SELECT ?d WHERE { ?d p:dimensionOf <${type}> ; p:order ?o FILTER NOT EXISTS { ?d p:chosenOnCreate true } } ORDER BY ?o LIMIT 1`)[0]?.d;

/** The reference briefing a type has, first match first (platform spec 3.3, Reference briefings). The choice is the type's alone. */
export function referenceFor(store: oxigraph.Store, ends: Ends, type: string): Reference {
  const contained = new Set(ends(type).filter((e) => e.kind === 'contains').map((e) => e.type)).size;
  if (contained >= 2) return 'HoldsWork';
  const dimension = lifecycleDimension(store, type);
  const moves = Boolean(dimension) && ask(store, `ASK { ?m p:appliesTo <${type}> ; p:effect/p:dimension <${dimension}> FILTER NOT EXISTS { ?m p:onDemand true } }`);
  if (moves) return 'MovesAlong';
  return contained ? 'HoldsWork' : 'IsReliedOn';
}

/** The ends of a type at which objects refer to it, without being contained in it or containing it. */
export const referringEnds = (ends: Ends, type: string): RelationshipEndDescription[] => ends(type).filter((e) => e.direction === 'in' && e.kind === 'related');

/** Follows a SHACL property path from a type through the ontology: relationships, then perhaps one property at its end. */
function walk(store: oxigraph.Store, ends: Ends, from: string, node: string): BriefingPath | { problem: string } {
  const steps = ask(store, `ASK { <${node}> rdf:first ?f }`) ? listMembers(store, node) : [node];
  const taken: string[] = [];
  const passed: string[] = [];
  let at = [from];
  for (const [i, step] of steps.entries()) {
    const inverse = select(store, `SELECT ?p WHERE { <${step}> sh:inversePath ?p }`)[0]?.p;
    const property = inverse ?? step;
    const reached = [...new Set(at.flatMap((t) => ends(t).filter((e) => e.relationship === property && e.direction === (inverse ? 'in' : 'out')).map((e) => e.type)))];
    taken.push(inverse ? `^<${property}>` : `<${property}>`);
    if (reached.length) {
      passed.push(...reached);
      at = reached;
      continue;
    }
    const holds = !inverse && i === steps.length - 1 && at.some((t) => ask(store, `ASK { { <${property}> p:dimensionOf <${t}> } UNION { ?shape (sh:targetClass|p:describes) <${t}> ; sh:property/sh:path <${property}> } }`));
    if (holds) return { steps: taken, types: passed, ends: at, property };
    return { problem: `follows ${local(property)} from ${at.map((t) => typeLabels(store, t).typeLabel).join(' or ')}, which the ontology does not have` };
  }
  return { steps: taken, types: passed, ends: at };
}

interface VersionRow {
  version: string;
  number: string;
  approvedOn?: string;
}

const versionsOf = (store: oxigraph.Store, briefing: string): VersionRow[] =>
  select(store, `SELECT ?version ?number ?on WHERE { ?version p:versionOfBriefing <${briefing}> ; p:briefingVersion ?number OPTIONAL { ?version p:approvedOn ?on } }`).map((r) => ({
    version: r.version,
    number: r.number,
    ...(r.on ? { approvedOn: r.on } : {}),
  }));

/** Orders version numbers part by part, so 1.10 comes after 1.9. */
function byNumber(a: VersionRow, b: VersionRow): number {
  const [x, y] = [a, b].map((v) => v.number.split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** The version of a briefing used on a day: the one the world pins, or else its latest approved. */
function versionInUse(store: oxigraph.Store, briefing: string, today: string): VersionRow | { refused: string } | undefined {
  const versions = versionsOf(store, briefing);
  const approved = (v: VersionRow) => v.approvedOn !== undefined && v.approvedOn <= today;
  const pins = select(store, `SELECT DISTINCT ?v WHERE { ?o a owl:Ontology ; p:namespace ?n ; p:pinsBriefing ?v }`).map((r) => r.v);
  const pinned = versions.find((v) => pins.includes(v.version));
  if (pinned && !approved(pinned)) return { refused: `Version ${pinned.number} is pinned but not approved yet` };
  return pinned ?? versions.filter(approved).sort(byNumber).at(-1);
}

/** The roles that own a type, and so its briefings (platform spec 3.7, Owners approve). */
export function briefingOwners(store: oxigraph.Store, type: string): string[] {
  const owners = select(store, `SELECT DISTINCT ?r WHERE { ?r a p:Role ; p:mayCreate <${type}> ; p:mayEdit <${type}> } ORDER BY ?r`).map((r) => r.r);
  return owners.length ? owners : [`${NS.p}StructureSteward`];
}

const notRun = (store: oxigraph.Store, at: string, subject: string, terms: string[]) =>
  select(store, `SELECT DISTINCT ?term WHERE { <${subject}> ?term ?v } ORDER BY ?term`)
    .filter(({ term }) => !terms.includes(term))
    .map(({ term }) => `${at} declares ${local(term)}, which the platform does not use`);

/** One question as declared, and everything wrong with it against the ontology and what the briefing's roles may read. */
function readQuestion(store: oxigraph.Store, { ends, access }: Reader, type: string, roles: string[], q: string): { question?: BriefingQuestion; order: number; problems: string[] } {
  const one = (property: string) => values(store, q, property)[0];
  const label = select(store, `SELECT ?l WHERE { <${q}> rdfs:label ?l }`)[0]?.l;
  const comment = select(store, `SELECT ?c WHERE { <${q}> rdfs:comment ?c }`)[0]?.c;
  const at = `“${label ?? local(q)}”`;
  const problems = notRun(store, at, q, QUESTION_TERMS);
  if (!ask(store, `ASK { <${q}> a p:BriefingQuestion }`)) problems.push(`${at} is not a briefing question`);
  if (!label?.trim() || !comment?.trim()) problems.push(`${at} needs a name and a sentence on what it counts`);
  for (const property of ['whyAsked', 'tier', 'order', 'reading', 'readsMetric', 'readsType', 'readsAlong', 'readsNumber', 'numberAsOf', 'outOf', 'spreadBy', 'pastDue', 'onDate', 'byPeriod', 'watchAt', 'riskAt', 'moreIsBetter'])
    if (values(store, q, property).length > 1) problems.push(`${at} gives more than one ${labelOf(store, `${NS.p}${property}`)}`);
  const order = Number(one('order') ?? NaN);
  if (!Number.isInteger(order)) problems.push(`${at} has no place in its tier`);
  const tier = TIERS.find((t) => one('tier') === `${NS.p}Tier-${t}`);
  const reading = (['metric', 'count', 'share', 'spread', 'overTime', 'days', 'list'] as const).find((r) => one('reading') === `${NS.p}Reading-${r}`);
  if (!tier) problems.push(`${at} is in no tier a briefing may fill`);
  if (!reading) problems.push(`${at} is answered by no reading the platform has`);
  if (!tier || !reading) return { order, problems };
  if (tier === 'vitalSigns' && !['metric', 'count', 'share', 'days'].includes(reading)) problems.push(`${at}: a vital sign is one number, so it is a metric, a count, a share or a number of days`);
  if (tier === 'shape' && !['share', 'spread', 'overTime'].includes(reading)) problems.push(`${at}: a shape is a share, a spread or a count over time`);
  if (tier === 'specifics' && reading !== 'list') problems.push(`${at}: the specifics are lists`);
  // What only one reading uses is refused on any other, so nothing declared is silently left out.
  const only: [string, BriefingReading[]][] = [['readsMetric', ['metric']], ['readsNumber', ['share']], ['numberAsOf', ['share']], ['outOf', ['share']], ['spreadBy', ['spread']], ['changedTo', ['overTime']], ['onDate', ['overTime', 'days']], ['byPeriod', ['overTime']], ['watchAt', ['metric', 'count', 'days']], ['riskAt', ['metric', 'count', 'days']], ['moreIsBetter', ['metric', 'count']]];
  for (const [property, readings] of only) if (one(property) !== undefined && !readings.includes(reading)) problems.push(`${at} gives ${labelOf(store, `${NS.p}${property}`)}, which its reading does not use`);
  if (reading === 'metric') for (const property of ['readsType', 'readsAlong', 'inState', 'pastDue']) if (one(property) !== undefined) problems.push(`${at} gives ${labelOf(store, `${NS.p}${property}`)}, which its metric already says`);
  if (reading === 'days') {
    for (const property of ['readsType', 'readsAlong', 'inState', 'pastDue']) if (one(property) !== undefined) problems.push(`${at} counts the object's own days, so it reaches no others`);
    if (one('onDate') && (one('watchAt') !== undefined || one('riskAt') !== undefined)) problems.push(`${at} counts to or from a date, whose deadline gives its health, so it takes no thresholds`);
    if (!one('onDate') && !lifecycleDimension(store, type)) problems.push(`${at} counts days at a stage, and ${typeLabels(store, type).pluralLabel.toLowerCase()} have none`);
  }
  const changedTo = values(store, q, 'changedTo');
  const period = (['week', 'month'] as const).find((p) => one('byPeriod') === `${NS.p}Period-${p}`);
  if (reading === 'overTime') {
    if (!period) problems.push(`${at} does not say whether it counts by week or by month`);
    if (changedTo.length > 0 === (one('onDate') !== undefined)) problems.push(`${at} counts over time either changes to a state or a date`);
  }
  const thresholds = ['watchAt', 'riskAt'].map(one);
  if (thresholds.some((t) => t !== undefined && !/^\d+$/.test(t))) problems.push(`${at}: its thresholds are whole numbers`);
  if (one('riskAt') !== undefined && one('watchAt') === undefined) problems.push(`${at} is at risk at a figure but never on watch`);

  const metric = one('readsMetric');
  const number = one('readsNumber');
  const reads = metric ? values(store, metric, 'metricOf')[0] : one('readsType');
  if (reading === 'metric' && (!metric || !ask(store, `ASK { <${metric}> a p:Metric }`))) problems.push(`${at} reads no metric of the ontology`);
  if (reads && !ask(store, `ASK { <${reads}> a p:ObjectType }`)) problems.push(`${at} reads ${local(reads)}, which is not an object type`);
  if (!reads && !number && reading !== 'days') problems.push(`${at} does not say what it reads`);
  if (number && ['readsType', 'readsAlong', 'inState', 'pastDue'].some((p) => one(p) !== undefined)) problems.push(`${at} reads a recorded number, so it reaches no objects`);
  if (number && !one('outOf')) problems.push(`${at} reads a recorded number out of nothing`);
  if (one('numberAsOf') && !number) problems.push(`${at} gives a date to a number it does not read`);
  if (reading === 'spread' && !one('spreadBy')) problems.push(`${at} does not say what it is spread by`);

  const path = (property: string, from: string): BriefingPath | undefined => {
    const node = one(property);
    if (!node) return undefined;
    const found = walk(store, ends, from, node);
    if ('problem' in found) {
      problems.push(`${at} ${found.problem}`);
      return undefined;
    }
    return found;
  };
  const isNumber = (property: string, types: string[]) => types.some((t) => ask(store, `ASK { ?s (sh:targetClass|p:describes) <${t}> ; sh:property ?ps . ?ps sh:path <${property}> ; sh:datatype ?dt FILTER(?dt IN (xsd:integer, xsd:decimal)) }`));
  const along = path('readsAlong', type);
  if (along && (along.property || !along.ends.includes(reads!))) problems.push(`${at}: its path does not reach ${typeLabels(store, reads!).pluralLabel.toLowerCase()}`);
  if (reads && !one('readsAlong') && !containedTypes(ends, type).has(reads)) problems.push(`${at}: ${typeLabels(store, reads).pluralLabel.toLowerCase()} are not contained in ${typeLabels(store, type).pluralLabel.toLowerCase()}, and it gives no path to them`);
  const outOf = path('outOf', type);
  if (outOf && !(outOf.property && isNumber(outOf.property, outOf.ends))) problems.push(`${at}: what it is out of is not a number`);
  if (number && !isNumber(number, [type])) problems.push(`${at}: ${local(number)} is not a number of ${typeLabels(store, type).typeLabel}`);
  const asOf = one('numberAsOf');
  if (asOf && !ask(store, `ASK { ?s sh:targetClass <${type}> ; sh:property ?ps . ?ps sh:path <${asOf}> ; sh:datatype xsd:date }`)) problems.push(`${at}: ${local(asOf)} is not a date of ${typeLabels(store, type).typeLabel}`);
  const spreadBy = reads ? path('spreadBy', reads) : undefined;
  if (spreadBy?.property && !ask(store, `ASK { { <${spreadBy.property}> p:valuesFrom ?s } UNION { ?ps sh:path <${spreadBy.property}> ; sh:in ?l } }`)) problems.push(`${at}: ${local(spreadBy.property)} has no set of values to spread by`);
  const states = values(store, q, 'inState');
  if (reads) for (const s of [...states, ...changedTo]) if (!ask(store, `ASK { ?d p:dimensionOf <${reads}> ; p:valuesFrom ?set . <${s}> skos:inScheme ?set }`)) problems.push(`${at}: ${local(s)} is not a state of ${typeLabels(store, reads).typeLabel}`);
  const pastDue = one('pastDue');
  if (reads && pastDue && !ask(store, `ASK { ?s sh:targetClass <${reads}> ; sh:property ?ps . ?ps sh:path <${pastDue}> ; sh:datatype xsd:date }`)) problems.push(`${at}: ${local(pastDue)} is not a date of ${typeLabels(store, reads).typeLabel}`);
  const onDate = one('onDate');
  const dated = reading === 'days' ? type : reads;
  if (dated && onDate && !ask(store, `ASK { ?s sh:targetClass <${dated}> ; sh:property ?ps . ?ps sh:path <${onDate}> ; sh:datatype xsd:date }`)) problems.push(`${at}: ${local(onDate)} is not a date of ${typeLabels(store, dated).typeLabel}`);
  if (problems.length) return { order, problems };

  const question: BriefingQuestion = {
    key: local(q).replace(/[^A-Za-z0-9-]/g, '-'),
    tier, label: label!, comment: comment!, reading, states,
    ...(one('whyAsked') ? { why: one('whyAsked')! } : {}),
    ...(reads ? { type: reads } : {}),
    ...(metric ? { metric } : {}),
    ...(along ? { along } : {}),
    ...(pastDue ? { pastDue } : {}),
    ...(number ? { number: { property: number, ...(asOf ? { asOf } : {}) } } : {}),
    ...(outOf ? { outOf } : {}),
    ...(spreadBy ? { spreadBy } : {}),
    ...(changedTo.length ? { changedTo } : {}),
    ...(onDate ? { onDate } : {}),
    ...(period ? { period } : {}),
    ...Object.fromEntries((['watchAt', 'riskAt', 'moreIsBetter'] as const).flatMap((p) => (one(p) === undefined ? [] : [[p, one(p)!]]))),
  };
  // Every reading is over something the briefing's roles may read (platform spec 3.3, Checked, and never in the way).
  for (const role of roles) {
    const { reached, unseen } = access(role);
    const why = unreadable(store, ends, type, question, (t) => reached.has(t), (p) => unseen.has(p));
    if (why) problems.push(`${at} reads ${why}, which the ${labelOf(store, role)} may not`);
  }
  return problems.length ? { order, problems } : { question, order, problems };
}

/** The properties a question reads: its metric's and its own states, dates, numbers and what it is spread by. */
function propertiesRead(store: oxigraph.Store, from: string, q: BriefingQuestion): string[] {
  const stage = q.reading === 'days' && !q.onDate ? lifecycleDimension(store, from) : undefined;
  const states = [...q.states, ...(q.changedTo ?? []), ...(q.metric ? values(store, q.metric, 'inState') : [])];
  const dimensions = q.type && states.length ? select(store, `SELECT DISTINCT ?d WHERE { ?d p:dimensionOf <${q.type}> ; p:valuesFrom ?s . ?v skos:inScheme ?s FILTER(?v IN (${states.map((s) => `<${s}>`).join(', ')})) }`).map((r) => r.d) : [];
  return [
    ...dimensions,
    ...(q.metric ? values(store, q.metric, 'pastDue') : []),
    ...[q.pastDue, q.number?.property, q.number?.asOf, q.outOf?.property, q.spreadBy?.property, q.onDate, stage].filter((p): p is string => Boolean(p)),
  ];
}

/**
 * What of a question's reading someone may not read, by name, or undefined when they may read it all: every type it goes
 * through, and every property it reads. One hidden by a business rule on some objects is never read for a figure.
 */
export function unreadable(store: oxigraph.Store, ends: Ends, from: string, q: BriefingQuestion, reaches: (type: string) => boolean, hides: (property: string) => boolean): string | undefined {
  const types = [...(q.type ? [q.type] : []), ...[q.along, q.outOf, q.spreadBy].flatMap((p) => p?.types ?? [])];
  const type = types.find((t) => !reaches(t));
  if (type) return typeLabels(store, type).pluralLabel.toLowerCase();
  if (q.type && !q.along && !containedTypes(ends, from, reaches).has(q.type)) return `what lies between it and its ${typeLabels(store, q.type).pluralLabel.toLowerCase()}`;
  const property = propertiesRead(store, from, q).find((p) => hides(p) || ask(store, `ASK { ?rule p:hides <${p}> }`));
  return property && labelOf(store, property);
}

interface VersionRead {
  questions: BriefingQuestion[];
  problems: string[];
  /** What is wrong with the version itself, rather than with one of its questions. */
  own: string[];
  /** What is wrong with each question, by the question. */
  ofQuestion: Map<string, string[]>;
}

/** A version's questions, in order, and everything wrong with it. */
function readVersion(store: oxigraph.Store, reader: Reader, briefing: string, { version, number }: VersionRow): VersionRead {
  const type = values(store, briefing, 'briefs')[0];
  const roles = values(store, briefing, 'briefingFor');
  const problems = notRun(store, 'It', version, VERSION_TERMS);
  if (!/^\d+(\.\d+)*$/.test(number)) problems.push('A version is numbers separated by dots, such as 1.0');
  for (const property of ['briefingVersion', 'owner', 'approvedOn', 'guidance', 'versionOfBriefing']) if (values(store, version, property).length > 1) problems.push(`It gives more than one ${labelOf(store, `${NS.p}${property}`)}`);
  if (values(store, version, 'approvedOn').some((on) => !/^\d{4}-\d{2}-\d{2}$/.test(on))) problems.push('Its approval is a date');
  if (!values(store, version, 'guidance')[0]?.trim()) problems.push('It has no guidance');
  const owner = values(store, version, 'owner')[0];
  const owners = briefingOwners(store, type);
  if (!owner || !owners.includes(owner)) problems.push(`Its owner must own ${typeLabels(store, type).pluralLabel.toLowerCase()}: ${owners.map((o) => labelOf(store, o)).join(' or ')}`);
  const read = values(store, version, 'question').map((q) => ({ q, ...readQuestion(store, reader, type, roles, q) }));
  const questions = read.filter((r) => r.question).sort((a, b) => TIERS.indexOf(a.question!.tier) - TIERS.indexOf(b.question!.tier) || a.order - b.order).map((r) => r.question!);
  if (!read.length) problems.push('It asks no question');
  for (const tier of TIERS) {
    const count = questions.filter((q) => q.tier === tier).length;
    if (count > TIER_LIMIT[tier]) problems.push(`It asks ${count} questions in ${labelOf(store, `${NS.p}Tier-${tier}`)}, where at most ${TIER_LIMIT[tier]} fit`);
    const places = read.filter((r) => r.question?.tier === tier).map((r) => r.order);
    if (new Set(places).size < places.length) problems.push(`It gives two questions the same place in ${labelOf(store, `${NS.p}Tier-${tier}`)}`);
  }
  return { questions, own: problems, ofQuestion: new Map(read.map((r) => [r.q, r.problems])), problems: [...problems, ...read.flatMap((r) => r.problems)] };
}

/** One version of a briefing as declared, checked: its questions that pass, and what is wrong, with it and with each question. */
export function checkVersion(store: oxigraph.Store, ends: Ends, briefing: string, version: string): Omit<VersionRead, 'problems'> {
  const row = versionsOf(store, briefing).find((v) => v.version === version);
  if (!row) return { questions: [], own: ['It has no number'], ofQuestion: new Map() };
  const { questions, own, ofQuestion } = readVersion(store, readerOf(store, ends), briefing, row);
  return { questions, own: [...briefingProblems(store, briefing), ...own], ofQuestion };
}

/** A role's own briefing for a type, whether or not it can be used: its versions, the latest last, and any the world pins. */
export function briefingOf(store: oxigraph.Store, type: string, role: string): { briefing: string; label: string; roles: string[]; versions: { version: string; number: string }[]; pinned?: string } | undefined {
  const briefing = select(store, `SELECT ?b WHERE { ?b a p:Briefing ; p:briefs <${type}> ; p:briefingFor <${role}> } ORDER BY ?b LIMIT 1`)[0]?.b;
  if (!briefing) return undefined;
  const versions = versionsOf(store, briefing).sort(byNumber).map(({ version, number }) => ({ version, number }));
  const pinned = select(store, `SELECT ?v WHERE { ?o a owl:Ontology ; p:namespace ?n ; p:pinsBriefing ?v . ?v p:versionOfBriefing <${briefing}> } LIMIT 1`)[0]?.v;
  return { briefing, label: labelOf(store, briefing), roles: values(store, briefing, 'briefingFor'), versions, ...(pinned ? { pinned } : {}) };
}

/** What is wrong with a world's briefing itself, whatever its version. */
function briefingProblems(store: oxigraph.Store, briefing: string): string[] {
  const problems = notRun(store, 'It', briefing, BRIEFING_TERMS);
  if (!ask(store, `ASK { <${briefing}> rdfs:label ?l ; rdfs:comment ?c }`)) problems.push('It needs a name and a sentence on what it is for');
  const [types, adapts] = [values(store, briefing, 'briefs'), values(store, briefing, 'adaptsBriefing')];
  if (types.length !== 1 || !ask(store, `ASK { <${types[0]}> a p:ObjectType }`)) problems.push('It is for one object type');
  if (adapts.length !== 1 || !references(store).includes(adapts[0])) problems.push('It adapts one of the platform’s reference briefings');
  for (const role of values(store, briefing, 'briefingFor')) if (!ask(store, `ASK { <${role}> a p:Role }`)) problems.push(`It is for ${local(role)}, which is not a role`);
  return problems;
}

/** The reference briefings the platform has: those for any type. */
const references = (store: oxigraph.Store) => select(store, `SELECT ?b WHERE { ?b a p:Briefing FILTER NOT EXISTS { ?b p:adaptsBriefing ?x } FILTER NOT EXISTS { ?b p:briefs ?t } } ORDER BY ?b`).map((r) => r.b);

/** Everything wrong with the briefings a world declares, approved or not, each as a sentence that names its briefing. */
export function briefingErrors(store: oxigraph.Store, ends: Ends = (type) => relationshipEnds(store, type)): string[] {
  const problems: string[] = [];
  const reader = readerOf(store, ends);
  const known = references(store);
  const seen = new Map<string, string>();
  for (const { b } of select(store, `SELECT ?b WHERE { ?b a p:Briefing } ORDER BY ?b`)) {
    if (known.includes(b)) continue;
    const label = labelOf(store, b);
    const own = briefingProblems(store, b);
    problems.push(...own.map((p) => `${label}: ${p}`));
    if (own.length) continue;
    const type = values(store, b, 'briefs')[0];
    const roles = values(store, b, 'briefingFor');
    for (const role of roles.length ? roles : ['']) {
      const other = seen.get(`${type} ${role}`);
      if (other) problems.push(`${label} is for the same type and ${role ? `the ${labelOf(store, role)}` : 'everyone'}, as is ${other}`);
      else seen.set(`${type} ${role}`, label);
    }
    for (const v of versionsOf(store, b)) problems.push(...readVersion(store, reader, b, v).problems.map((p) => `${label} ${v.number}: ${p}`));
  }
  return problems;
}

/**
 * The briefings a person is given on a type, one for each of their roles, once each: the role's own for the type, or else
 * the type's, or else the reference (platform spec 3.3, Specific briefings). One that does not pass its check is passed
 * over for the type's reference, and says why. A type nothing can refer to, that neither holds work nor moves, has none, unless declared.
 */
export function briefingsFor(store: oxigraph.Store, ends: Ends, type: string, roles: string[], today: string): BriefingInForce[] {
  const given: BriefingInForce[] = [];
  const reader = readerOf(store, ends);
  for (const role of roles) {
    let refused: BriefingInForce['refused'];
    let chosen: BriefingInForce | undefined;
    const declared = select(
      store,
      `SELECT ?b ?mine WHERE { ?b a p:Briefing ; p:briefs <${type}> OPTIONAL { ?b p:briefingFor ?r } FILTER(!BOUND(?r) || ?r = <${role}>) BIND(BOUND(?r) AS ?mine) } ORDER BY DESC(?mine) ?b`,
    );
    for (const { b, mine } of declared) {
      const label = labelOf(store, b);
      const inUse = versionInUse(store, b, today);
      // One with no approved version is a draft, which nobody else sees.
      if (!inUse) continue;
      const own = briefingProblems(store, b);
      const clash = declared.filter((d) => d.mine === mine).length > 1 ? ['Another briefing is for the same type and role'] : [];
      const read = 'refused' in inUse ? { questions: [], problems: [inUse.refused] } : own.length || clash.length ? { questions: [], problems: [...own, ...clash] } : readVersion(store, reader, b, inUse);
      const version = 'refused' in inUse ? undefined : inUse;
      if (!version || read.problems.length) {
        const owner = version && values(store, version.version, 'owner')[0];
        refused = { label: version ? `${label}, version ${version.number}` : label, owner: owner ?? briefingOwners(store, type)[0], problems: read.problems };
        break;
      }
      chosen = { briefing: b, label, version: version.version, number: version.number, reference: false, adapts: labelOf(store, values(store, b, 'adaptsBriefing')[0]), ...(mine === 'true' ? { role } : {}), questions: read.questions };
      break;
    }
    chosen ??= referenceInForce(store, ends, type, today);
    if (!chosen) continue;
    const same = given.find((g) => g.briefing === chosen.briefing);
    if (same) {
      same.refused ??= refused;
      same.roles!.push(role);
    } else given.push({ ...chosen, roles: [role], ...(refused ? { refused } : {}) });
  }
  return given;
}

/** The type's reference briefing. One that nothing can refer to has nothing to be briefed on, so its details stand alone. */
function referenceInForce(store: oxigraph.Store, ends: Ends, type: string, today: string): BriefingInForce | undefined {
  const reference = referenceFor(store, ends, type);
  if (reference === 'IsReliedOn' && !referringEnds(ends, type).length) return undefined;
  const briefing = `${NS.p}${reference}`;
  const inUse = versionInUse(store, briefing, today);
  if (!inUse || 'refused' in inUse) return undefined;
  const label = labelOf(store, briefing);
  return { briefing, label, version: inUse.version, number: inUse.number, reference: true, adapts: label, questions: [] };
}
