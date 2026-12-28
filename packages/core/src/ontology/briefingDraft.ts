import type * as oxigraph from 'oxigraph';
import { accessibleTypes, unseenProperties } from './access';
import { briefingOf, containedTypes, lifecycleDimension, referenceFor, referringEnds, TIER_LIMIT, unreadable, type BriefingPeriod, type BriefingQuestion, type BriefingReading, type BriefingTier } from './briefings';
import { typeLabels, type RelationshipEndDescription } from './ends';
import { NS, select } from './ontology';

/**
 * A briefing being written (platform spec 3.3, Briefings, Drafted by a model, approved by a person): what a draft holds,
 * what of the ontology it may be made from, and how it becomes a version of a briefing. Browser-safe. Nothing here changes
 * what is in use: the gateway checks a draft with the same rules as any briefing, and an approved one is applied as a
 * change to the structure (section 3.7).
 */

/** One step of a path: a relationship or property by its address, with ^ before it when it is followed the other way. */
export type DraftStep = string;

export interface DraftQuestion {
  tier: BriefingTier;
  label: string;
  /** What its figure counts. */
  comment: string;
  /** Why the role needs it, in a sentence. Empty when nobody has said. */
  why: string;
  reading: BriefingReading;
  metric?: string;
  type?: string;
  /** The way to the objects reached. Absent for those contained in the object, however deep. */
  along?: DraftStep[];
  states?: string[];
  pastDue?: string;
  number?: string;
  numberAsOf?: string;
  outOf?: DraftStep[];
  spreadBy?: DraftStep[];
  changedTo?: string[];
  onDate?: string;
  period?: BriefingPeriod;
  watchAt?: number;
  riskAt?: number;
  moreIsBetter?: boolean;
}

/** How a role is to be briefed on objects of a type. */
export interface BriefingDraft {
  type: string;
  role: string;
  /** The latest version of the role's own briefing when it was started, which it may only follow. Absent for a first one. */
  after?: string;
  guidance: string;
  questions: DraftQuestion[];
}

/** The most questions a draft may hold, and the longest its texts may be. */
export const DRAFT_LIMITS = { questions: 24, label: 120, comment: 400, why: 400, guidance: 4000 } as const;
export const DRAFT_TIERS: BriefingTier[] = ['vitalSigns', 'shape', 'specifics'];
/** The readings each tier takes (platform spec 3.3, From general to specific). */
export const TIER_READINGS: Record<BriefingTier, BriefingReading[]> = {
  vitalSigns: ['metric', 'count', 'share', 'days'],
  shape: ['share', 'spread', 'overTime'],
  specifics: ['list'],
};
const READINGS: BriefingReading[] = ['metric', 'count', 'share', 'spread', 'overTime', 'days', 'list'];

// ---------------------------------------------------------------- reading a draft given from outside

/** An address with nothing in it that could end it early: it goes into queries and statements. */
const ADDRESS = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s<>"{}|\\^`]+$/;

/** A draft as given by a page or a model, taken apart and put together again from what a draft may hold, or why it is none. */
export function parseDraft(given: unknown): BriefingDraft | { problems: string[] } {
  const problems: string[] = [];
  const g = (given && typeof given === 'object' ? given : {}) as Record<string, unknown>;
  const address = (of: Record<string, unknown>, key: string, at: string): string | undefined => {
    const value = of[key];
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'string' && ADDRESS.test(value)) return value;
    problems.push(`${at}: ${key} is not an address`);
    return undefined;
  };
  const text = (of: Record<string, unknown>, key: 'label' | 'comment' | 'why' | 'guidance', at: string): string => {
    const value = of[key] ?? '';
    if (typeof value !== 'string') problems.push(`${at}: its ${key} is not text`);
    else if (value.length > DRAFT_LIMITS[key]) problems.push(`${at}: its ${key} is longer than ${DRAFT_LIMITS[key]} characters`);
    return typeof value === 'string' ? value.trim() : '';
  };
  const addresses = (of: Record<string, unknown>, key: string, at: string, steps: boolean): string[] | undefined => {
    const value = of[key];
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value) || value.length > 40 || value.some((v) => typeof v !== 'string' || !ADDRESS.test(steps ? v.replace(/^\^/, '') : v))) {
      problems.push(`${at}: ${key} is not a list of addresses`);
      return undefined;
    }
    return value.length ? [...value] : undefined;
  };
  const type = address(g, 'type', 'The draft');
  const role = address(g, 'role', 'The draft');
  const after = address(g, 'after', 'The draft');
  if (!type || !role) problems.push('A draft names the type and the role it is for');
  const guidance = text(g, 'guidance', 'The draft');
  const list = Array.isArray(g.questions) ? g.questions : [];
  if (!Array.isArray(g.questions)) problems.push('A draft holds questions');
  if (list.length > DRAFT_LIMITS.questions) problems.push(`A draft holds at most ${DRAFT_LIMITS.questions} questions`);
  const questions = list.slice(0, DRAFT_LIMITS.questions).map((item, i): DraftQuestion => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const at = typeof q.label === 'string' && q.label.trim() ? `“${q.label.trim().slice(0, 60)}”` : `Question ${i + 1}`;
    const tier = DRAFT_TIERS.find((t) => t === q.tier);
    const reading = READINGS.find((r) => r === q.reading);
    if (!tier) problems.push(`${at} is in no tier a briefing may fill`);
    if (!reading) problems.push(`${at} is answered by no reading the platform has`);
    const whole = (key: 'watchAt' | 'riskAt') => {
      const value = q[key];
      if (value === undefined || value === null) return undefined;
      if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1_000_000) return value;
      problems.push(`${at}: its thresholds are whole numbers`);
      return undefined;
    };
    const period = q.period === 'week' || q.period === 'month' ? q.period : undefined;
    return clean({
      tier: tier ?? 'specifics',
      label: text(q, 'label', at),
      comment: text(q, 'comment', at),
      why: text(q, 'why', at),
      reading: reading ?? 'list',
      metric: address(q, 'metric', at),
      type: address(q, 'type', at),
      along: addresses(q, 'along', at, true),
      states: addresses(q, 'states', at, false),
      pastDue: address(q, 'pastDue', at),
      number: address(q, 'number', at),
      numberAsOf: address(q, 'numberAsOf', at),
      outOf: addresses(q, 'outOf', at, true),
      spreadBy: addresses(q, 'spreadBy', at, true),
      changedTo: addresses(q, 'changedTo', at, false),
      onDate: address(q, 'onDate', at),
      period,
      watchAt: whole('watchAt'),
      riskAt: whole('riskAt'),
      moreIsBetter: q.moreIsBetter === true ? true : undefined,
    });
  });
  if (problems.length) return { problems };
  return { type: type!, role: role!, ...(after ? { after } : {}), guidance, questions };
}

const clean = <T extends object>(of: T): T => Object.fromEntries(Object.entries(of).filter(([, v]) => v !== undefined)) as T;

// ---------------------------------------------------------------- a draft as a version, and back

/** One statement of a version, its value by what it is. */
export type Write = (subject: string, property: string, value: { iri: string } | { text: string } | { whole: number } | { yes: true } | { day: string }) => void;

/** A draft written as a version: what it became. */
export interface WrittenVersion {
  briefing: string;
  label: string;
  version: string;
  number: string;
  /** Every role the briefing is for. */
  roles: string[];
  /** Each question's address, in the draft's order. */
  questions: string[];
  /** True when the role had no briefing of its own for the type. */
  first: boolean;
}

/** Writes a draft as the next version of the role's own briefing for the type, or as the first version of a new one. */
export function writeVersion(store: oxigraph.Store, endsOf: Ends, draft: BriefingDraft, as: { namespace: string; owner: string; day: string }, write: Write): WrittenVersion {
  const p = (name: string) => `${NS.p}${name}`;
  const own = briefingOf(store, draft.type, draft.role);
  const [type, role] = [typeLabels(store, draft.type).typeLabel, labelIn(store, draft.role)];
  let briefing = own?.briefing;
  const label = own?.label ?? `${type}, for the ${role}`;
  if (!briefing) {
    const base = `${as.namespace}${local(draft.type)}For${local(draft.role)}Briefing`;
    briefing = base;
    for (let n = 2; select(store, `SELECT ?x WHERE { <${briefing}> ?x ?y } LIMIT 1`).length; n++) briefing = `${base}${n}`;
    write(briefing, `${NS.rdf}type`, { iri: p('Briefing') });
    write(briefing, `${NS.rdfs}label`, { text: label });
    write(briefing, `${NS.rdfs}comment`, { text: `How the ${role} is briefed on ${lower(typeLabels(store, draft.type).pluralLabel)}.` });
    write(briefing, p('briefs'), { iri: draft.type });
    write(briefing, p('briefingFor'), { iri: draft.role });
    write(briefing, p('adaptsBriefing'), { iri: p(referenceFor(store, endsOf, draft.type)) });
  }
  const [major, minor] = (own?.versions.at(-1)?.number ?? '').split('.').map(Number);
  const number = own?.versions.length ? `${major}.${(minor || 0) + 1}` : '1.0';
  const version = `${briefing}-${number}`;
  write(version, `${NS.rdf}type`, { iri: p('BriefingVersion') });
  write(version, p('versionOfBriefing'), { iri: briefing });
  write(version, p('briefingVersion'), { text: number });
  write(version, p('owner'), { iri: as.owner });
  write(version, p('approvedOn'), { day: as.day });
  if (draft.guidance) write(version, p('guidance'), { text: draft.guidance });
  return { briefing, label, version, number, roles: own?.roles ?? [draft.role], questions: writeQuestions(version, draft.questions, write), first: !own?.versions.length };
}

/** Writes a version's questions as statements, in the order the draft gives them within each tier: each question's address, in the draft's order. */
export function writeQuestions(version: string, questions: DraftQuestion[], write: Write): string[] {
  const p = (name: string) => `${NS.p}${name}`;
  const list = (at: string, steps: DraftStep[]): string => {
    const node = (step: DraftStep, name: string) => {
      if (!step.startsWith('^')) return step;
      write(name, `${NS.sh}inversePath`, { iri: step.slice(1) });
      return name;
    };
    if (steps.length === 1) return node(steps[0], at);
    steps.forEach((step, i) => {
      write(`${at}-${i + 1}`, `${NS.rdf}first`, { iri: node(step, `${at}-${i + 1}-step`) });
      write(`${at}-${i + 1}`, `${NS.rdf}rest`, { iri: i + 1 < steps.length ? `${at}-${i + 2}` : `${NS.rdf}nil` });
    });
    return `${at}-1`;
  };
  const places = new Map<BriefingTier, number>();
  return questions.map((q, i) => {
    const iri = `${version}-q${i + 1}`;
    const place = (places.get(q.tier) ?? 0) + 1;
    places.set(q.tier, place);
    write(version, p('question'), { iri });
    write(iri, `${NS.rdf}type`, { iri: p('BriefingQuestion') });
    if (q.label) write(iri, `${NS.rdfs}label`, { text: q.label });
    if (q.comment) write(iri, `${NS.rdfs}comment`, { text: q.comment });
    if (q.why) write(iri, p('whyAsked'), { text: q.why });
    write(iri, p('tier'), { iri: p(`Tier-${q.tier}`) });
    write(iri, p('order'), { whole: place });
    write(iri, p('reading'), { iri: p(`Reading-${q.reading}`) });
    for (const [property, value] of [['readsMetric', q.metric], ['readsType', q.type], ['pastDue', q.pastDue], ['readsNumber', q.number], ['numberAsOf', q.numberAsOf], ['onDate', q.onDate], ['byPeriod', q.period && p(`Period-${q.period}`)]] as const) {
      if (value) write(iri, p(property), { iri: value });
    }
    for (const [property, steps] of [['readsAlong', q.along], ['outOf', q.outOf], ['spreadBy', q.spreadBy]] as const) {
      if (steps?.length) write(iri, p(property), { iri: list(`${iri}-${property}`, steps) });
    }
    for (const state of q.states ?? []) write(iri, p('inState'), { iri: state });
    for (const state of q.changedTo ?? []) write(iri, p('changedTo'), { iri: state });
    if (q.watchAt !== undefined) write(iri, p('watchAt'), { whole: q.watchAt });
    if (q.riskAt !== undefined) write(iri, p('riskAt'), { whole: q.riskAt });
    if (q.moreIsBetter) write(iri, p('moreIsBetter'), { yes: true });
    return iri;
  });
}

const unwrapped = (step: string): DraftStep => step.replace(/[<>]/g, '');

/** A question in use as a draft holds it, to start a new version from. */
export function asDraftQuestion(q: BriefingQuestion): DraftQuestion {
  return clean({
    tier: q.tier,
    label: q.label,
    comment: q.comment,
    why: q.why ?? '',
    reading: q.reading,
    metric: q.metric,
    // A metric says its own type.
    type: q.metric ? undefined : q.type,
    along: q.along?.steps.map(unwrapped),
    states: q.states.length ? q.states : undefined,
    pastDue: q.pastDue,
    number: q.number?.property,
    numberAsOf: q.number?.asOf,
    outOf: q.outOf?.steps.map(unwrapped),
    spreadBy: q.spreadBy?.steps.map(unwrapped),
    changedTo: q.changedTo,
    onDate: q.onDate,
    period: q.period,
    watchAt: q.watchAt === undefined ? undefined : Number(q.watchAt),
    riskAt: q.riskAt === undefined ? undefined : Number(q.riskAt),
    moreIsBetter: q.moreIsBetter === 'true' ? true : undefined,
  });
}

/** What a question reads, whatever it is called and wherever it is put. */
const readsOf = (q: DraftQuestion) =>
  JSON.stringify([q.reading, q.metric, q.type, q.along, [...(q.states ?? [])].sort(), q.pastDue, q.number, q.numberAsOf, q.outOf, q.spreadBy, [...(q.changedTo ?? [])].sort(), q.onDate, q.period]);

/** What a draft changes of the questions before it, each by its name. */
export function questionChanges(before: DraftQuestion[], after: DraftQuestion[]): { added: string[]; removed: string[]; changed: string[]; reordered: boolean } {
  const left = [...before];
  const take = (match: (q: DraftQuestion) => boolean) => {
    const at = left.findIndex(match);
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  // The same question by its name first, so one of two that read the same is not taken for the other.
  const pairs = after.map((q) => ({ q, was: take((b) => b.label === q.label) }));
  for (const pair of pairs) pair.was ??= take((b) => readsOf(b) === readsOf(pair.q));
  const same = (a: DraftQuestion, b: DraftQuestion) => readsOf(a) === readsOf(b) && (['tier', 'label', 'comment', 'why', 'watchAt', 'riskAt', 'moreIsBetter'] as const).every((k) => a[k] === b[k]);
  const kept = pairs.filter((x) => x.was);
  const inTiers = (questions: DraftQuestion[]) => DRAFT_TIERS.map((t) => questions.filter((q) => q.tier === t).map((q) => q.label));
  return {
    added: pairs.filter((x) => !x.was).map((x) => x.q.label),
    removed: left.map((q) => q.label),
    changed: kept.filter((x) => !same(x.was!, x.q)).map((x) => (x.was!.label === x.q.label ? x.q.label : `${x.was!.label}, now ${x.q.label}`)),
    reordered: JSON.stringify(inTiers(before.filter((b) => kept.some((x) => x.was === b && same(b, x.q))))) !== JSON.stringify(inTiers(kept.filter((x) => same(x.was!, x.q)).map((x) => x.q))),
  };
}

// ---------------------------------------------------------------- what a draft may be made from

/** A term by its address and its name. */
export interface Named {
  iri: string;
  label: string;
}

/** A path, by its steps, and how people read it. */
export interface NamedPath {
  steps: DraftStep[];
  label: string;
}

/** One way from the object to others of a type. */
export interface MaterialWay extends NamedPath {
  /** How many objects it reaches, from every object of the type briefed on that the person may read. */
  objects: number;
}

/** A type the briefing can reach, and what can be asked of its objects. */
export interface MaterialType extends Named {
  pluralLabel: string;
  description?: string;
  /** The way with no steps is through what the object contains, however deep. */
  ways: MaterialWay[];
  states: { iri: string; label: string; values: Named[] }[];
  dates: (Named & { deadline?: true })[];
  spreads: NamedPath[];
  /** What people do on them, by name. */
  methods: string[];
}

export interface MaterialMetric extends Named {
  description?: string;
  type: string;
  /** True when the role watches it. */
  watched?: true;
}

/** Everything a draft for a role and a type may be made from, each part something the role and the person may both read. */
export interface BriefingMaterial {
  type: Named & { pluralLabel: string; description?: string };
  role: Named & { description?: string };
  types: MaterialType[];
  metrics: MaterialMetric[];
  /** Numbers recorded of the object itself. */
  numbers: Named[];
  /** Numbers a share can be out of: the object's own, and those of the one object a relationship leads to. */
  wholes: NamedPath[];
  /** Dates of the object itself. */
  dates: (Named & { deadline?: true })[];
  /** The name of the object's lifecycle, when it has one the role reads: its days at a stage can be counted. */
  stage?: string;
}

/** Who a draft's material is for: what they may reach, and which properties they never see. */
export interface MaterialReader {
  reaches(type: string): boolean;
  hides(property: string): boolean;
  /** How many objects of a type a path reaches from the objects briefed on, among those that exist for the person. */
  count(path: string, type: string): number;
}

type Ends = (type: string) => RelationshipEndDescription[];

const local = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
const comment = (store: oxigraph.Store, iri: string) => select(store, `SELECT ?c WHERE { <${iri}> rdfs:comment ?c } LIMIT 1`)[0]?.c;
const step = (e: RelationshipEndDescription): DraftStep => (e.direction === 'in' ? `^${e.relationship}` : e.relationship);
const following = (s: DraftStep) => (s.startsWith('^') ? `^<${s.slice(1)}>` : `<${s}>`);
const lower = (name: string) => name.split(' ').map((w) => (/^[A-Z]{2}/.test(w) ? w : w.toLowerCase())).join(' ');

/** What a role may read of the ontology, and nothing a rule hides from anyone (platform spec 3.3, Checked). */
export function readableBy(store: oxigraph.Store, role: string): Pick<MaterialReader, 'reaches' | 'hides'> {
  const reached = new Set(accessibleTypes(store, role));
  const unseen = new Set([...unseenProperties(store, role), ...select(store, `SELECT DISTINCT ?x WHERE { ?rule p:hides ?x }`).map((r) => r.x)]);
  return { reaches: (t) => reached.has(t), hides: (x) => unseen.has(x) };
}

/** What a draft for a role and a type may be made from. */
export function materialFor(store: oxigraph.Store, endsOf: Ends, type: string, role: string, reader: MaterialReader): BriefingMaterial {
  const ends: Ends = (t) => endsOf(t).filter((e) => reader.reaches(e.type) && !reader.hides(e.relationship));
  const named = (iri: string): Named => ({ iri, label: labelIn(store, iri) });
  /** A type's own properties of these datatypes, in its shape's words where the property has none of its own. */
  const ofKind = (t: string, kinds: string[]): Named[] =>
    select(store, `SELECT DISTINCT ?x ?own ?named WHERE { ?s (sh:targetClass|p:describes) <${t}> ; sh:property ?ps . ?ps sh:path ?x ; sh:datatype ?dt FILTER(isIRI(?x) && ?dt IN (${kinds.join(', ')}))
        OPTIONAL { ?x rdfs:label ?own } OPTIONAL { ?ps sh:name ?named } } ORDER BY ?x`)
      .filter((r) => !reader.hides(r.x))
      .map((r) => ({ iri: r.x, label: r.own ?? r.named ?? local(r.x) }));
  // A date is read from the type's own shape alone, as the check reads it.
  const dates = (t: string) => select(store, `SELECT DISTINCT ?x ?own ?named ?due WHERE { ?s sh:targetClass <${t}> ; sh:property ?ps . ?ps sh:path ?x ; sh:datatype xsd:date FILTER(isIRI(?x))
        OPTIONAL { ?x rdfs:label ?own } OPTIONAL { ?ps sh:name ?named } OPTIONAL { ?x p:isDeadline ?due } } ORDER BY ?x`)
    .filter((r) => !reader.hides(r.x))
    .map((r) => ({ iri: r.x, label: r.own ?? r.named ?? local(r.x), ...(r.due === 'true' ? { deadline: true as const } : {}) }));

  const ways = new Map<string, MaterialWay[]>();
  const add = (t: string, way: NamedPath, path: string) => {
    const objects = reader.count(path, t);
    if (objects) ways.set(t, [...(ways.get(t) ?? []), { ...way, objects }]);
  };
  const contained = containedTypes(ends, type);
  for (const [t, way] of contained) {
    // Each relationship by which one type on the way contains the next.
    const path = way.slice(1).map((to, i) => `(${ends(way[i]).filter((e) => e.kind === 'contains' && e.type === to).map((e) => following(step(e))).join('|')})`);
    add(t, { steps: [], label: `in the ${lower(typeLabels(store, type).typeLabel)}, however deep` }, path.join('/'));
  }
  for (const first of ends(type)) {
    if (first.type !== type && !(first.kind === 'contains')) add(first.type, { steps: [step(first)], label: first.label }, following(step(first)));
    for (const second of ends(first.type)) {
      // Back the way it came, or on through what it already contains, reaches nothing new.
      if (second.type === type || (second.relationship === first.relationship && second.direction !== first.direction)) continue;
      if (first.kind === 'contains' && second.kind === 'contains') continue;
      add(second.type, { steps: [step(first), step(second)], label: `${first.label} ${lower(first.pluralLabel)}, ${second.label}` }, `${following(step(first))}/${following(step(second))}`);
    }
  }

  const spreadsOf = (t: string): NamedPath[] => {
    const coded = select(store, `SELECT DISTINCT ?x ?own ?named WHERE { { ?x p:dimensionOf <${t}> } UNION { ?s (sh:targetClass|p:describes) <${t}> ; sh:property ?ps . ?ps sh:path ?x { ?x p:valuesFrom ?set } UNION { ?ps sh:in ?in } OPTIONAL { ?ps sh:name ?named } } FILTER(isIRI(?x)) FILTER NOT EXISTS { ?x a p:Relationship }
        OPTIONAL { ?x rdfs:label ?own } } ORDER BY ?x`).filter((r) => !reader.hides(r.x));
    const found = [...new Map(coded.map((r) => [r.x, { steps: [r.x], label: r.own ?? r.named ?? local(r.x) }])).values()];
    // The objects each belongs to, the nearest way to each type: what it is part of, or the one object it refers to.
    const seen = new Set([t, type]);
    let frontier: { at: string; steps: DraftStep[] }[] = [{ at: t, steps: [] }];
    for (let depth = 0; depth < 3; depth++) {
      const next: typeof frontier = [];
      for (const { at, steps } of frontier) {
        for (const e of ends(at)) {
          if (seen.has(e.type) || !(e.one || e.kind === 'partOf')) continue;
          seen.add(e.type);
          const way = { at: e.type, steps: [...steps, step(e)] };
          next.push(way);
          // One relationship to objects of several types is one way to belong, whichever type each is.
          const alike = found.find((f) => f.steps.join(' ') === way.steps.join(' '));
          if (alike) alike.label = alike.label.replace(/ each belongs to$/, ` or ${lower(e.typeLabel)} each belongs to`);
          else found.push({ steps: way.steps, label: `the ${lower(e.typeLabel)} each belongs to` });
        }
      }
      frontier = next;
    }
    return found;
  };

  const types = [...ways].map(([t, found]): MaterialType => {
    const labels = typeLabels(store, t);
    const description = comment(store, t);
    return {
      iri: t,
      label: labels.typeLabel,
      pluralLabel: labels.pluralLabel,
      ...(description ? { description } : {}),
      // The nearest first: what it contains, then one step away, then two.
      ways: [...found].sort((a, b) => a.steps.length - b.steps.length),
      states: select(store, `SELECT ?d ?label ?set WHERE { ?d p:dimensionOf <${t}> ; rdfs:label ?label ; p:valuesFrom ?set OPTIONAL { ?d p:order ?o } } ORDER BY ?o ?d`)
        .filter((d) => !reader.hides(d.d))
        .map((d) => ({ iri: d.d, label: d.label, values: select(store, `SELECT ?v ?l WHERE { ?v skos:inScheme <${d.set}> ; skos:prefLabel ?l OPTIONAL { ?v p:order ?o } } ORDER BY ?o ?v`).map((v) => ({ iri: v.v, label: v.l })) })),
      dates: dates(t),
      spreads: spreadsOf(t),
      methods: select(store, `SELECT DISTINCT ?l WHERE { ?m a p:Method ; p:appliesTo <${t}> ; rdfs:label ?l } ORDER BY ?l`).map((r) => r.l),
    };
  });

  const metrics = select(store, `SELECT ?m ?label ?comment ?type (EXISTS { <${role}> p:watches ?m } AS ?watched) WHERE { ?m a p:Metric ; rdfs:label ?label ; p:metricOf ?type OPTIONAL { ?m rdfs:comment ?comment } } ORDER BY DESC(?watched) ?label`)
    .filter((m) => contained.has(m.type) && ways.has(m.type) && !unreadable(store, endsOf, type, { key: '', tier: 'vitalSigns', label: '', comment: '', reading: 'metric', metric: m.m, type: m.type, states: [] }, reader.reaches, reader.hides))
    .map((m): MaterialMetric => ({ iri: m.m, label: m.label, ...(m.comment ? { description: m.comment } : {}), type: m.type, ...(m.watched === 'true' ? { watched: true } : {}) }));

  const NUMBERS = ['xsd:integer', 'xsd:decimal'];
  const numbers = ofKind(type, NUMBERS);
  const wholes: NamedPath[] = [
    ...numbers.map((n) => ({ steps: [n.iri], label: n.label })),
    ...ends(type).filter((e) => e.one).flatMap((e) => ofKind(e.type, NUMBERS).map((n) => ({ steps: [step(e), n.iri], label: `${n.label}, of its ${lower(e.typeLabel)}` }))),
  ];
  const lifecycle = lifecycleDimension(store, type);
  const [typeOf, roleOf] = [comment(store, type), comment(store, role)];
  return {
    type: { iri: type, label: typeLabels(store, type).typeLabel, pluralLabel: typeLabels(store, type).pluralLabel, ...(typeOf ? { description: typeOf } : {}) },
    role: { ...named(role), ...(roleOf ? { description: roleOf } : {}) },
    types: types.sort((a, b) => Number(!contained.has(a.iri)) - Number(!contained.has(b.iri)) || a.pluralLabel.localeCompare(b.pluralLabel)),
    metrics,
    numbers,
    wholes,
    dates: dates(type),
    ...(lifecycle && !reader.hides(lifecycle) ? { stage: labelIn(store, lifecycle) } : {}),
  };
}

const labelIn = (store: oxigraph.Store, iri: string) => select(store, `SELECT ?l WHERE { { <${iri}> skos:prefLabel ?l } UNION { <${iri}> rdfs:label ?l } } LIMIT 1`)[0]?.l ?? local(iri);

/** The briefing's paths and terms joined to its material, so a question in use that goes further than two relationships can be kept as it is. */
export function withQuestions(store: oxigraph.Store, material: BriefingMaterial, questions: DraftQuestion[], reader: MaterialReader): BriefingMaterial {
  const said = (steps: DraftStep[]) => steps.map((s) => labelIn(store, s.replace(/^\^/, ''))).join(', ');
  const has = (paths: NamedPath[], steps: DraftStep[]) => paths.some((x) => x.steps.join(' ') === steps.join(' '));
  const readable = (steps: DraftStep[]) => steps.every((s) => !reader.hides(s.replace(/^\^/, '')));
  const types = material.types.map((t) => ({ ...t, ways: [...t.ways], spreads: [...t.spreads] }));
  const wholes = [...material.wholes];
  for (const q of questions) {
    const metricOf = q.metric && material.metrics.find((m) => m.iri === q.metric)?.type;
    const t = types.find((x) => x.iri === (q.type ?? metricOf));
    if (t && q.along && !has(t.ways, q.along) && readable(q.along)) {
      const objects = reader.count(q.along.map(following).join('/'), t.iri);
      if (objects) t.ways.push({ steps: q.along, label: said(q.along), objects });
    }
    if (t && q.spreadBy && !has(t.spreads, q.spreadBy) && readable(q.spreadBy)) t.spreads.push({ steps: q.spreadBy, label: said(q.spreadBy) });
    if (q.outOf && !has(wholes, q.outOf) && readable(q.outOf)) wholes.push({ steps: q.outOf, label: said(q.outOf) });
  }
  return { ...material, types, wholes };
}

/** What a question names that its material does not hold, as sentences: a model may name nothing it was not given. */
export function outsideMaterial(material: BriefingMaterial, q: DraftQuestion): string[] {
  const at = `“${q.label}”`;
  const problems: string[] = [];
  const same = (a: DraftStep[]) => (b: NamedPath) => a.join(' ') === b.steps.join(' ');
  if (q.metric && !material.metrics.some((m) => m.iri === q.metric)) problems.push(`${at} names a metric it was not given`);
  const t = q.type ? material.types.find((x) => x.iri === q.type) : undefined;
  if (q.type && !t) problems.push(`${at} names a type it was not given`);
  if (t) {
    if (!t.ways.some(same(q.along ?? []))) problems.push(`${at} gives a way to ${lower(t.pluralLabel)} it was not given`);
    const states = new Set(t.states.flatMap((s) => s.values.map((v) => v.iri)));
    if ([...(q.states ?? []), ...(q.changedTo ?? [])].some((s) => !states.has(s))) problems.push(`${at} names a state of ${lower(t.pluralLabel)} it was not given`);
    if (q.pastDue && !t.dates.some((d) => d.iri === q.pastDue)) problems.push(`${at} names a date of ${lower(t.pluralLabel)} it was not given`);
    if (q.spreadBy && !t.spreads.some(same(q.spreadBy))) problems.push(`${at} spreads ${lower(t.pluralLabel)} by something it was not given`);
    if (q.onDate && q.reading !== 'days' && !t.dates.some((d) => d.iri === q.onDate)) problems.push(`${at} names a date of ${lower(t.pluralLabel)} it was not given`);
  }
  if (q.reading === 'days' && q.onDate && !material.dates.some((d) => d.iri === q.onDate)) problems.push(`${at} names a date of its own it was not given`);
  if (q.number && !material.numbers.some((n) => n.iri === q.number)) problems.push(`${at} names a number it was not given`);
  if (q.numberAsOf && !material.dates.some((d) => d.iri === q.numberAsOf)) problems.push(`${at} names a date of its own it was not given`);
  if (q.outOf && !material.wholes.some(same(q.outOf))) problems.push(`${at} is out of a number it was not given`);
  return problems;
}

/**
 * What of the reference briefing can be declared as questions, to write a role's first briefing from (platform spec 3.3,
 * Written by hand): the metrics the role watches, the stages of what the object holds or is referred to by, and its own days.
 */
export function startingQuestions(store: oxigraph.Store, endsOf: Ends, material: BriefingMaterial): DraftQuestion[] {
  const { role, type } = material;
  const one = lower(type.label);
  const days: DraftQuestion[] = [
    ...material.dates.filter((d) => d.deadline).slice(0, 1).map((d): DraftQuestion => ({ tier: 'vitalSigns', label: d.label, comment: `The days until or since the ${one}’s ${lower(d.label)}.`, why: '', reading: 'days', onDate: d.iri })),
    ...(material.stage ? [{ tier: 'vitalSigns' as const, label: 'Days at this stage', comment: `The days since the ${one}’s ${lower(material.stage)} last changed.`, why: '', reading: 'days' as const }] : []),
  ];
  const watched = material.metrics.filter((m) => m.watched).map((m): DraftQuestion => ({ tier: 'vitalSigns', label: m.label, comment: m.description ?? m.label, why: `The ${role.label} watches it.`, reading: 'metric', metric: m.iri }));
  const referring = new Set(referringEnds(endsOf, type.iri).map((e) => `^${e.relationship}`));
  const staged = material.types.flatMap((t) => {
    const way = t.ways.find((w) => !w.steps.length) ?? t.ways.find((w) => w.steps.length === 1 && referring.has(w.steps[0]));
    const dimension = lifecycleDimension(store, t.iri);
    if (!way || !dimension || !t.states.some((s) => s.iri === dimension)) return [];
    return [{ t, way, dimension: t.states.find((s) => s.iri === dimension)! }];
  }).sort((a, b) => b.way.objects - a.way.objects);
  const stages = staged.slice(0, TIER_LIMIT.shape).map(({ t, way, dimension }): DraftQuestion => ({
    tier: 'shape', label: `Where do the ${lower(t.pluralLabel)} stand?`, comment: `The ${lower(t.pluralLabel)} ${way.steps.length ? `that refer to the ${one}` : `in the ${one}`}, by ${lower(dimension.label)}.`, why: '',
    reading: 'spread', type: t.iri, ...(way.steps.length ? { along: way.steps } : {}), spreadBy: [dimension.iri],
  }));
  return [...[...watched, ...days].slice(0, TIER_LIMIT.vitalSigns), ...stages];
}
