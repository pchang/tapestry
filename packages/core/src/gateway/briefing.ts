import type * as oxigraph from 'oxigraph';
import { lifecycleDimension, referenceFor, referringEnds, TIER_LIMIT, unreadable, type BriefingInForce, type BriefingPath, type BriefingPeriod, type BriefingQuestion, type BriefingReading, type BriefingTier, type Reference } from '../ontology/briefings';
import { typeLabels, type RelationshipEndDescription } from '../ontology/ends';
import { DEADLINE_HOLDS, select } from '../ontology/ontology';
import type { ObjectSummary } from './gateway';
import { middle, type HeldNumber } from './lists';

/**
 * Answering a briefing's questions about one object, as one person may read it (platform spec 3.3, Briefings). Every
 * figure is counted here from the graph as it is now. The gateway says what the person may read and run; nothing here
 * decides that.
 */

export type Health = 'on track' | 'watch' | 'at risk';

export type FigureReading = BriefingReading | 'amount';

/** A part of a spread: a state or value, or the object its objects belong to. */
export interface BriefingPart {
  key: string;
  /** The value's name, or the object's identifier. */
  label: string;
  /** What people call the object, when the part is one. */
  title?: string;
  count: number;
}

export interface BriefingFigure {
  /** Names the figure within its object's overview, to open its objects (`briefingObjects`). */
  key: string;
  label: string;
  /** What it counts, in a sentence. */
  comment: string;
  /** One a briefing may declare, or an amount, which only a reference briefing gives. */
  reading: FigureReading;
  /** The type counted, in the plural. Absent for a number the graph records. */
  pluralLabel?: string;
  typeLabel?: string;
  /** Absent only for a recorded number nobody has recorded yet. */
  count?: number;
  /** A number the objects counted hold: its total where it adds up, or else the middle one, with the lowest and highest. */
  amount?: { total: number; unit?: string } | { lowest: number; middle: number; highest: number; unit?: string };
  health?: Health;
  /** A share's whole, and what it is when it is not simply every object reached. Absent when the graph records none. */
  whole?: { count: number; label?: string };
  /** The date a recorded number was so. */
  asOf?: string;
  /** For days: the date they are counted from or to, and which, such as "since" or "due". */
  on?: { label: string; date: string };
  /** For a count over time: what each part is. A part's key is then the day its period starts. */
  period?: BriefingPeriod;
  /** A spread's parts: in the ontology's order for states and values, the longest first for objects. */
  parts?: BriefingPart[];
  /** Whether the parts have an order of their own, as lifecycle stages do. */
  ordered?: boolean;
  /** A list's first few objects, in To do's order. */
  objects?: ObjectSummary[];
  /** False for a recorded number, the object's own amount or a number of days, which count no objects here. */
  opens: boolean;
}

/** One kind of work waiting in the object: a task, on how many of the objects contained in it. */
export interface BriefingWork {
  key: string;
  method: string;
  label: string;
  typeLabel: string;
  pluralLabel: string;
  count: number;
}

/** Work waiting in the object that is someone else's: how many of its objects a role holds a task on, or nobody may move. */
export interface BriefingHeld {
  key: string;
  /** Absent for what waits for nobody. */
  role?: string;
  count: number;
}

/** A task open on the object itself, and who holds it: the person, others by role, or nobody. */
export interface BriefingStep {
  label: string;
  mine: boolean;
  roles: string[];
}

/** A tier's figures: those shown, then those past the tier's limit, for someone with several roles. */
export interface BriefingFigures {
  shown: BriefingFigure[];
  more: BriefingFigure[];
}

export interface BriefingView {
  /** The briefings it came from, one for each of the person's roles, each once. */
  briefings: { label: string; version: string; role?: string; reference: boolean; adapts: string }[];
  /**
   * The rules', or its sentence as a model worded it (`model`). `mayBeWorded` when a connected model may word it: the
   * rules' sentence stands until `verdict` gives one. `reason` says why a model's could not be used.
   */
  verdict: { health?: Health; sentence: string; model?: string; mayBeWorded?: true; reason?: string };
  /** `next` only for an object that moves along: the steps open on it. The rest is the work on what is around it. */
  yourMove: { next?: BriefingStep[]; mine: BriefingWork[]; held: BriefingHeld[] };
  vitalSigns: BriefingFigures;
  shape: BriefingFigures;
  specifics: BriefingFigures;
  /** True when the person's assignments limit what the figures cover. */
  scoped?: boolean;
  /** Briefings that could not be used, and why, for someone who holds their owner's role. */
  refused?: { label: string; problems: string[] }[];
  /** True for someone who may change how people are briefed on objects of this type: a person who holds a role that owns it. */
  mayChange?: true;
}

/** What the gateway tells a briefing about the person and the graph. */
export interface BriefingSource {
  store: oxigraph.Store;
  today: string;
  /** The person's roles, first the ones whose work domain holds the object's type. */
  roles: string[];
  ends(type: string): RelationshipEndDescription[];
  reaches(type: string): boolean;
  hides(property: string): boolean;
  /** Whether an object exists for the person. */
  visible(object: string): boolean;
  summary(object: string): ObjectSummary;
  labelOf(iri: string): string;
  /** The objects a metric counts for the person, in the whole world. */
  metricMatches(metric: string, type: string): string[];
  /** Which of a type's objects have these states and are past this date. */
  matching(type: string, states: string[], pastDue?: string): string[];
  healthOf(count: number, watch?: string, risk?: string, more?: string): Health | undefined;
  /** Each task open now on these objects: the person's own, or who holds it. */
  tasksOn(objects: Map<string, string[]>): Promise<OpenTask[]>;
  /** How much the person's roles work on a type: 2 for running a task on it, 1 for any other method, creating or editing, 0 for reading. */
  worksOn(type: string): 0 | 1 | 2;
  /** The numbers these objects of a type hold that the person may read. */
  numbersOf(objects: string[], type: string): HeldNumber[];
}

export interface OpenTask {
  object: string;
  type: string;
  method: string;
  label: string;
  mine: boolean;
  /** For one that is not the person's: the roles that hold it, by IRI, or none when nobody may do it. */
  roles: string[];
}

/** A figure with the objects behind it, which only `briefingObjects` gives in full. */
interface Answer extends BriefingFigure {
  tier: BriefingTier;
  /** What it reads, so a reading two briefings share is shown once. */
  reads: string;
  behind: string[];
  partsBehind: Map<string, string[]>;
  /** How the verdict says it, when not by its name and count. */
  said?: string;
}

/** An object contained in the one briefed on, however deep, and which of its direct parts it is in or is. */
interface Contained {
  type: string;
  part: string;
}

const FEW = 5;
/** The most amounts among an overview's vital signs. */
const AMOUNTS = 2;
/** How many weeks or months a count over time goes back. */
const PERIODS = 12;
const blank = { opens: false, behind: [] as string[] };
const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const periodName = (start: string, period: BriefingPeriod) =>
  period === 'month' ? new Date(`${start}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : `Week of ${new Date(`${start}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
/** A key safe in an address and in a view, from an IRI. */
const keyOf = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1).replace(/[^A-Za-z0-9-]/g, '-');
const oneOf = (iris: Iterable<string>) => [...iris].map((i) => `<${i}>`).join(' ');
const lowerFirst = (text: string) => (/^[A-Z]{2}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1));
const inText = (name: string) => name.split(' ').map((w) => (/^[A-Z]{2}/.test(w) ? w : w.toLowerCase())).join(' ');
const joined = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));

/** A figure in running text: "3 open data queries", "1 site with payment overdue". */
export function countedAs(figure: Pick<BriefingFigure, 'label' | 'count' | 'typeLabel' | 'pluralLabel'>): string {
  const [name, plural, single] = [inText(figure.label), inText(figure.pluralLabel ?? ''), inText(figure.typeLabel ?? '')];
  if (!plural || !name.includes(plural)) return `${lowerFirst(figure.label)}: ${figure.count}`;
  return `${figure.count} ${figure.count === 1 ? name.replace(plural, single) : name}`;
}

export class Briefing {
  /** What the type is briefed as, whatever briefing asks the questions: whose work the person's move and verdict are about. */
  private readonly kind: Reference;
  private containedObjects?: Map<string, Contained>;
  private referringObjects?: Map<string, string>;
  private own?: Promise<OpenTask[]>;
  private tasks?: Promise<OpenTask[]>;
  private answered?: Promise<Answer[]>;

  constructor(
    private readonly source: BriefingSource,
    private readonly object: string,
    private readonly type: string,
    private readonly inForce: BriefingInForce[],
  ) {
    this.kind = referenceFor(source.store, source.ends, type);
  }

  private q(query: string) {
    return select(this.source.store, query);
  }

  // ---------------------------------------------------------------- reaching objects

  /** Every object contained in this one, however deep, through types the person reads and objects that exist for them. */
  private contained(): Map<string, Contained> {
    if (this.containedObjects) return this.containedObjects;
    const found = new Map<string, Contained>();
    let frontier = new Map([[this.type, [this.object]]]);
    while (frontier.size) {
      const next = new Map<string, string[]>();
      for (const [type, objects] of frontier) {
        for (const end of this.source.ends(type)) {
          if (end.kind !== 'contains' || !this.source.reaches(end.type)) continue;
          const link = end.direction === 'out' ? `?whole <${end.relationship}> ?o` : `?o <${end.relationship}> ?whole`;
          for (const { whole, o } of this.q(`SELECT ?whole ?o WHERE { VALUES ?whole { ${oneOf(objects)} } ${link} . ?o a <${end.type}> } ORDER BY ?o`)) {
            if (o === this.object || found.has(o) || !this.source.visible(o)) continue;
            found.set(o, { type: end.type, part: found.get(whole)?.part ?? o });
            next.set(end.type, [...(next.get(end.type) ?? []), o]);
          }
        }
      }
      frontier = next;
    }
    return (this.containedObjects = found);
  }

  private containedOf(type: string): string[] {
    return [...this.contained()].filter(([, c]) => c.type === type).map(([o]) => o);
  }

  /** What each object reaches along a path, a step at a time, through objects that exist for the person. */
  private follow(starts: string[], path: BriefingPath): Map<string, Set<string>> {
    let at = new Map(starts.map((s) => [s, new Set([s])]));
    for (const [i, step] of path.steps.entries()) {
      const isValue = path.property !== undefined && i === path.steps.length - 1;
      const from = new Set([...at.values()].flatMap((ends) => [...ends]));
      if (!from.size) return at;
      const links = new Map<string, string[]>();
      for (const { a, b } of this.q(`SELECT ?a ?b WHERE { VALUES ?a { ${oneOf(from)} } ?a ${step} ?b } ORDER BY ?b`)) {
        if (isValue || this.source.visible(b)) links.set(a, [...(links.get(a) ?? []), b]);
      }
      at = new Map([...at].map(([s, ends]) => [s, new Set([...ends].flatMap((e) => links.get(e) ?? []))]));
    }
    return at;
  }

  /** The objects a question reaches, before it is narrowed to states or dates. */
  private reached(q: BriefingQuestion): string[] {
    if (!q.along) return this.containedOf(q.type!);
    const ends = [...(this.follow([this.object], q.along).get(this.object) ?? [])];
    const typed = new Set(ends.length ? this.q(`SELECT ?o WHERE { VALUES ?o { ${oneOf(ends)} } ?o a <${q.type}> }`).map((r) => r.o) : []);
    return ends.filter((o) => typed.has(o));
  }

  /** Objects in To do's order: the nearest deadline, then the most urgent, then by identifier (platform spec 5.1). */
  inOrder(objects: string[]): string[] {
    if (!objects.length) return [];
    const rows = new Map(
      this.q(`SELECT ?o ?id (MIN(?date) AS ?due) (MAX(?u) AS ?urgency) WHERE { VALUES ?o { ${oneOf(objects)} } ?o p:identifier ?id
        OPTIONAL { ?o ?p ?date . ${DEADLINE_HOLDS} } OPTIONAL { ?o ?d ?v . ?d a p:StateDimension . ?v p:urgency ?u } } GROUP BY ?o ?id`).map((r) => [r.o, r]),
    );
    const key = (o: string) => rows.get(o) ?? {};
    return [...objects].sort((x, y) => {
      const [a, b] = [key(x), key(y)] as Record<string, string | undefined>[];
      return (a.due ?? '9999').localeCompare(b.due ?? '9999') || Number(b.urgency ?? 0) - Number(a.urgency ?? 0) || (a.id ?? x).localeCompare(b.id ?? y, undefined, { numeric: true });
    });
  }

  // ---------------------------------------------------------------- answering a question

  /** The objects as a list's first few: those whose names people see, in To do's order. */
  private few(objects: string[]): Pick<Answer, 'objects' | 'behind'> {
    const ordered = this.inOrder(objects);
    return { objects: ordered.slice(0, FEW).map((o) => this.source.summary(o)), behind: ordered };
  }

  /** The number a path or property leads to, when it leads to exactly one. */
  private numberAt(values: Iterable<string>): number | undefined {
    const numbers = [...values].map(Number).filter((n) => Number.isFinite(n));
    return numbers.length === 1 ? numbers[0] : undefined;
  }

  /** The parts of a spread, with the objects in each: by a dimension or coded property in its order, or by the object belonged to. */
  private spread(objects: string[], by: BriefingPath): Pick<Answer, 'parts' | 'ordered' | 'partsBehind'> {
    const held = this.follow(objects, by);
    const behind = new Map<string, string[]>();
    const none: string[] = [];
    for (const [o, ends] of held) {
      if (!ends.size) none.push(o);
      for (const end of ends) behind.set(end, [...(behind.get(end) ?? []), o]);
    }
    const order = by.property ? this.valuesInOrder(by.property) : [...behind.keys()].sort((a, b) => behind.get(b)!.length - behind.get(a)!.length || this.source.labelOf(a).localeCompare(this.source.labelOf(b), undefined, { numeric: true }));
    // A value held but no longer offered, such as a retired state, still counts, after the rest.
    const values = [...order.filter((v) => behind.has(v)), ...[...behind.keys()].filter((v) => !order.includes(v))];
    const parts: BriefingPart[] = values.map((v) => ({ key: keyOf(v), ...(by.property ? { label: this.source.labelOf(v) } : this.named(v)), count: behind.get(v)!.length }));
    const partsBehind = new Map(values.map((v) => [keyOf(v), behind.get(v)!]));
    if (none.length) {
      parts.push({ key: 'none', label: 'Not recorded', count: none.length });
      partsBehind.set('none', none);
    }
    return { parts, ordered: Boolean(by.property), partsBehind };
  }

  /** An object as a part: its identifier, and what people call it. */
  private named(object: string): Pick<BriefingPart, 'label' | 'title'> {
    const { identifier, title } = this.source.summary(object);
    return { label: identifier, ...(title && title !== identifier ? { title } : {}) };
  }

  private valuesInOrder(property: string): string[] {
    return this.q(`SELECT DISTINCT ?v ?order WHERE { { <${property}> p:valuesFrom ?s . ?v skos:inScheme ?s } UNION { ?ps sh:path <${property}> ; sh:in/rdf:rest*/rdf:first ?v } OPTIONAL { ?v p:order ?order } } ORDER BY ?order ?v`).map((r) => r.v);
  }

  /** One question answered, or undefined when it has nothing to show or reads what the person may not. */
  private answer(q: BriefingQuestion): Answer | undefined {
    if (unreadable(this.source.store, this.source.ends, this.type, q, this.source.reaches, this.source.hides)) return undefined;
    const base = { key: q.key, tier: q.tier, label: q.label, comment: q.comment, reading: q.reading, opens: !q.number, behind: [] as string[], partsBehind: new Map<string, string[]>(), reads: this.readsOf(q) };
    const whole = (): BriefingFigure['whole'] => {
      const count = q.outOf && this.numberAt(this.follow([this.object], q.outOf).get(this.object) ?? []);
      return count ? { count, label: this.source.labelOf(q.outOf!.property!) } : undefined;
    };
    if (q.number) {
      const at = (property: string) => this.q(`SELECT ?v WHERE { <${this.object}> <${property}> ?v }`).map((r) => r.v);
      const count = this.numberAt(at(q.number.property));
      const asOf = q.number.asOf && at(q.number.asOf)[0];
      const [of] = [whole()];
      return { ...base, ...(count === undefined ? {} : { count }), ...(of ? { whole: of } : {}), ...(asOf ? { asOf } : {}) };
    }
    const reached = this.reached(q);
    // Nothing reached is nothing to show; reached but none in the state, such as nothing overdue, is a zero that stays.
    if (!reached.length) return undefined;
    const labels = typeLabels(this.source.store, q.type!);
    let counted = reached;
    if (q.metric || q.states.length || q.pastDue) {
      const kept = new Set(q.metric ? this.source.metricMatches(q.metric, q.type!) : this.source.matching(q.type!, q.states, q.pastDue));
      counted = reached.filter((o) => kept.has(o));
    }
    const answer: Answer = { ...base, ...labels, count: counted.length, behind: this.inOrder(counted) };
    if (q.reading === 'share') return { ...answer, ...(q.outOf ? (whole() ? { whole: whole() } : {}) : { whole: { count: reached.length } }) };
    if (q.reading === 'spread') return counted.length ? { ...answer, ...this.spread(counted, q.spreadBy!) } : undefined;
    if (q.reading === 'overTime') {
      const events = q.onDate
        ? this.q(`SELECT ?o ?on WHERE { VALUES ?o { ${oneOf(counted)} } ?o <${q.onDate}> ?on }`).map((r) => ({ o: r.o, on: r.on.slice(0, 10) }))
        : this.changes(counted, this.q(`SELECT DISTINCT ?d WHERE { ?d p:dimensionOf <${q.type}> ; p:valuesFrom ?s . ?v skos:inScheme ?s FILTER(?v IN (${q.changedTo!.map((v) => `<${v}>`).join(', ')})) }`).map((r) => r.d), q.changedTo);
      const { objects, ...over } = this.overTime(events, q.period!);
      return objects.length ? { ...answer, ...over, count: objects.length, behind: this.inOrder(objects) } : undefined;
    }
    if (q.reading === 'list') return counted.length ? { ...answer, ...this.few(counted) } : undefined;
    const health = this.source.healthOf(counted.length, q.watchAt, q.riskAt, q.moreIsBetter);
    return { ...answer, ...(health ? { health } : {}) };
  }

  private readsOf(q: BriefingQuestion): string {
    if (q.metric && !q.along) return `metric ${q.metric}`;
    return JSON.stringify([q.reading, q.type, q.along?.steps, [...q.states].sort(), q.pastDue, q.number, q.outOf?.steps, q.spreadBy?.steps, q.changedTo, q.onDate, q.period]);
  }

  // ---------------------------------------------------------------- over time, and days

  /** When each of these objects' given dimensions were changed, by the commits that recorded it: to these values, or to any. */
  private changes(objects: string[], dimensions: string[], to?: string[]): { o: string; on: string }[] {
    if (!objects.length || !dimensions.length) return [];
    return this.q(`SELECT ?o ?at WHERE { VALUES ?o { ${oneOf(objects)} } VALUES ?d { ${oneOf(dimensions)} } ${to ? `VALUES ?v { ${oneOf(to)} }` : ''}
      GRAPH ?commit { ?commit a p:Commit ; prov:startedAtTime ?at ; p:change ?ch . ?ch p:changedSubject ?o ; p:changedProperty ?d ; p:newValue ?v } } ORDER BY ?at ?o`).map((r) => ({ o: r.o, on: r.at.slice(0, 10) }));
  }

  /**
   * What happened in each period up to today, from the first in which anything did, at most twelve back (platform spec 3.3,
   * Over time). A period in which nothing happened is a zero, so the time between is seen.
   */
  private overTime(events: { o: string; on: string }[], period: BriefingPeriod): Pick<Answer, 'parts' | 'ordered' | 'period' | 'partsBehind'> & { objects: string[] } {
    const start = (day: string) => (period === 'month' ? `${day.slice(0, 7)}-01` : addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7)));
    const before = (day: string) => start(addDays(day, -1));
    const starts = [start(this.source.today)];
    while (starts.length < PERIODS) starts.unshift(before(starts[0]));
    const within = new Map(starts.map((s) => [s, new Set<string>()]));
    for (const { o, on } of events) if (on <= this.source.today) within.get(start(on))?.add(o);
    const first = starts.findIndex((s) => within.get(s)!.size);
    const shown = first < 0 ? [] : starts.slice(first);
    return {
      parts: shown.map((s) => ({ key: s, label: periodName(s, period), count: within.get(s)!.size })),
      ordered: true,
      period,
      partsBehind: new Map(shown.map((s) => [s, [...within.get(s)!]])),
      objects: [...new Set(shown.flatMap((s) => [...within.get(s)!]))],
    };
  }

  /** The tasks open on the object itself. */
  private ownTasks(): Promise<OpenTask[]> {
    return (this.own ??= this.source.tasksOn(new Map([[this.type, [this.object]]])));
  }

  /** How many days the object has been at its stage, when a commit recorded it reaching it, or else nothing: a seeded state has no date. */
  private daysAtStage(): Pick<Answer, 'count' | 'on'> | undefined {
    const dimension = lifecycleDimension(this.source.store, this.type);
    const now = dimension && this.q(`SELECT ?v WHERE { <${this.object}> <${dimension}> ?v }`)[0]?.v;
    const since = now && this.changes([this.object], [dimension], [now]).at(-1)?.on;
    return since ? { count: daysBetween(since, this.source.today), on: { label: 'since', date: since } } : undefined;
  }

  /** How many days until a date of the object's own, or since it, and at risk once a deadline has passed with a task still open. */
  private async daysTo(date: string, deadline: boolean): Promise<Pick<Answer, 'count' | 'on' | 'health' | 'said'>> {
    const [days, past] = [Math.abs(daysBetween(this.source.today, date)), date < this.source.today];
    const said = `${days} ${days === 1 ? 'day' : 'days'} overdue`;
    return {
      count: days,
      on: { label: deadline ? (past ? 'was due' : 'due') : past ? 'since' : 'until', date },
      ...(deadline && past && (await this.ownTasks()).length ? { health: 'at risk' as const, said } : {}),
    };
  }

  private async answerDays(q: BriefingQuestion): Promise<Answer | undefined> {
    if (unreadable(this.source.store, this.source.ends, this.type, q, this.source.reaches, this.source.hides)) return undefined;
    const date = q.onDate && this.q(`SELECT ?v WHERE { <${this.object}> <${q.onDate}> ?v }`)[0]?.v.slice(0, 10);
    const found = q.onDate ? date && (await this.daysTo(date, this.q(`SELECT ?p WHERE { VALUES (?o ?p) { (<${this.object}> <${q.onDate}>) } ${DEADLINE_HOLDS} }`).length > 0)) : this.daysAtStage();
    if (!found) return undefined;
    const health = this.source.healthOf(found.count!, q.watchAt, q.riskAt);
    return { ...blank, key: q.key, tier: q.tier, label: q.label, comment: q.comment, reading: 'days', reads: `days ${q.onDate ?? ''}`, partsBehind: new Map(), ...(health ? { health } : {}), ...found };
  }

  // ---------------------------------------------------------------- the reference briefings

  /** The objects that refer to this one, each with its type: what relies on it. */
  private referring(): Map<string, string> {
    if (this.referringObjects) return this.referringObjects;
    const found = new Map<string, string>();
    for (const end of referringEnds(this.source.ends, this.type)) {
      if (!this.source.reaches(end.type) || this.source.hides(end.relationship)) continue;
      for (const { o } of this.q(`SELECT DISTINCT ?o WHERE { ?o <${end.relationship}> <${this.object}> ; a <${end.type}> } ORDER BY ?o`)) if (o !== this.object && this.source.visible(o)) found.set(o, end.type);
    }
    return (this.referringObjects = found);
  }

  /** The objects whose work the overview is about: those that rely on this one, for a type that is relied on, or else those in it. */
  private around(): Map<string, string> {
    return this.kind === 'IsReliedOn' ? this.referring() : new Map([...this.contained()].map(([o, { type }]) => [o, type]));
  }

  /** Tasks open on what is around the object, the person's own and others'. */
  private openTasks(): Promise<OpenTask[]> {
    if (!this.tasks) {
      const byType = new Map<string, string[]>();
      for (const [o, type] of this.around()) byType.set(type, [...(byType.get(type) ?? []), o]);
      this.tasks = this.source.tasksOn(byType);
    }
    return this.tasks;
  }

  private figure(key: string, tier: BriefingTier, reading: FigureReading, label: string, comment: string, behind: string[]): Answer {
    return { ...blank, key: `${this.kind}-${key}`, tier, reading, label, comment, count: behind.length, behind, partsBehind: new Map(), opens: true, reads: `${this.kind} ${key}` };
  }

  /** The metrics the person's roles watch, counted within the object, those with something to count first. */
  private watched(types: string[]): Answer[] {
    const watched = this.source.roles.length ? this.q(`SELECT DISTINCT ?m ?label ?comment ?type WHERE { VALUES ?role { ${oneOf(this.source.roles)} } ?role p:watches ?m . ?m rdfs:label ?label ; rdfs:comment ?comment ; p:metricOf ?type } ORDER BY ?label`) : [];
    return watched
      .filter((m) => types.includes(m.type))
      .flatMap((m) => this.answer({ key: `${this.kind}-${keyOf(m.m)}`, tier: 'vitalSigns', label: m.label, comment: m.comment, reading: 'metric', type: m.type, metric: m.m, states: [] }) ?? [])
      .sort((a, b) => Number(b.count! > 0) - Number(a.count! > 0));
  }

  /** What still has a task open and is past its deadline; nothing when none of it has a deadline. */
  private overdue(waiting: string[], comment: string): Answer | undefined {
    const dated = waiting.length ? this.q(`SELECT DISTINCT ?o ?date ?p WHERE { VALUES ?o { ${oneOf(waiting)} } ?o ?p ?date . ${DEADLINE_HOLDS} }`).filter((r) => !this.source.hides(r.p)) : [];
    if (!dated.length) return undefined;
    return this.figure('overdue', 'vitalSigns', 'count', 'Overdue', comment, this.inOrder([...new Set(dated.filter((r) => r.date.slice(0, 10) < this.source.today).map((r) => r.o))]));
  }

  /**
   * The types of what is around the object, first those the person's roles work on, then those with the most work waiting,
   * then the most of them (platform spec 3.3, From the description, for each role).
   */
  private byConcern(waiting: Set<string>): { type: string; objects: string[]; works: 0 | 1 | 2 }[] {
    const byType = new Map<string, string[]>();
    for (const [o, type] of this.around()) byType.set(type, [...(byType.get(type) ?? []), o]);
    return [...byType]
      .map(([type, objects]) => ({ type, objects, works: this.source.worksOn(type), waits: objects.filter((o) => waiting.has(o)).length }))
      .sort((a, b) => b.works - a.works || b.waits - a.waits || b.objects.length - a.objects.length);
  }

  /** How many of the first type with a task open wait: for the person, out of all of them, when it is a type they run tasks on, or else for anyone. */
  private waitingShare(tasks: OpenTask[], concern: ReturnType<Briefing['byConcern']>, how: string): Answer | undefined {
    const first = concern.find((c) => c.works === 2 || tasks.some((t) => t.type === c.type));
    if (!first) return undefined;
    const yours = first.works === 2;
    const waits = new Set(tasks.filter((t) => t.type === first.type && (t.mine || !yours)).map((t) => t.object));
    const labels = typeLabels(this.source.store, first.type);
    const plural = inText(labels.pluralLabel);
    return {
      ...this.figure('work', 'vitalSigns', 'share', yours ? `${labels.pluralLabel} waiting for you` : `${labels.pluralLabel} still open`, `The ${plural} ${how} that ${yours ? 'have a task open to you' : 'still have a task open'}, of all of them.`, this.inOrder([...waits])),
      ...labels, whole: { count: first.objects.length }, reads: `work ${first.type}`,
    };
  }

  /** The numbers around the object, in the same order of types: those that add up first, then, of the first type alone, one most of its objects have and that differs among them. */
  private amounts(concern: ReturnType<Briefing['byConcern']>, how: string): Answer[] {
    const found = concern.flatMap(({ type, objects }, i) =>
      this.source.numbersOf(objects, type).flatMap((n) => {
        const held = objects.filter((o) => n.held[o] !== undefined);
        const values = held.map((o) => n.held[o]).sort((a, b) => a - b);
        const tells = i === 0 && held.length > objects.length / 2 && new Set(values).size > 1;
        if (!n.addsUp && !tells) return [];
        const labels = typeLabels(this.source.store, type);
        const exact = (x: number) => Number(x.toPrecision(12));
        const amount = { ...(n.addsUp ? { total: exact(values.reduce((sum, v) => sum + v, 0)) } : { lowest: values[0], middle: exact(middle(values)), highest: values.at(-1)! }), ...(n.unit ? { unit: n.unit } : {}) };
        const label = `${labels.typeLabel} ${inText(n.label)}`;
        return [{ ...this.figure(`amount-${keyOf(type)}-${keyOf(n.key)}`, 'vitalSigns', 'amount', label, `The ${inText(n.label)} of the ${inText(labels.pluralLabel)} ${how}: ${n.addsUp ? 'in total' : 'the middle one, with the lowest and the highest'}, over those that have one.`, this.inOrder(held)), ...labels, amount }];
      }),
    );
    return [...found.filter((a) => 'total' in a.amount), ...found.filter((a) => !('total' in a.amount))].slice(0, AMOUNTS);
  }

  /** How the first of these types with classifying states, chosen when an object is created, divides by them. */
  private divided(concern: ReturnType<Briefing['byConcern']>, how: string): Answer[] {
    const { store, hides } = this.source;
    for (const { type, objects } of concern) {
      for (const { d } of this.q(`SELECT ?d WHERE { ?d p:dimensionOf <${type}> ; p:chosenOnCreate true ; p:order ?o } ORDER BY ?o`)) {
        if (hides(d)) continue;
        const spread = this.spread(objects, { steps: [`<${d}>`], types: [], ends: [type], property: d });
        // One value for all of them, or none recorded, tells nothing apart.
        if (spread.parts!.filter((p) => p.key !== 'none').length < 2) continue;
        const labels = typeLabels(store, type);
        const [plural, by] = [inText(labels.pluralLabel), inText(this.source.labelOf(d))];
        return [{ ...this.figure(`divided-${keyOf(type)}`, 'shape', 'spread', `How do the ${plural} divide by ${by}?`, `The ${plural} ${how}, by ${by}.`, this.inOrder(objects)), ...labels, ...spread, reads: JSON.stringify(['spread', type, d]) }];
      }
    }
    return [];
  }

  /** The person's vital signs over what is around the object: the metrics they watch, what waits, what is overdue, then amounts, within the tier's room. */
  private signs(tasks: OpenTask[], concern: ReturnType<Briefing['byConcern']>, how: string, room: number, share = true): Answer[] {
    const waiting = [...new Set(tasks.map((t) => t.object))];
    const overdue = this.overdue(waiting, `What ${how === 'this contains' ? how : 'refers to this'} that is past its deadline and still has a task open.`);
    const kept = room - (overdue ? 1 : 0);
    const watched = this.watched(concern.map((c) => c.type)).slice(0, Math.max(kept, 0));
    const work = share ? this.waitingShare(tasks, concern, how) : undefined;
    // A metric they watch over the same type already says how it is.
    const said = work && watched.some((w) => w.typeLabel === work.typeLabel);
    const first = [...watched, ...(work && !said && watched.length < kept ? [work] : []), ...(overdue ? [overdue] : [])];
    return [...first, ...this.amounts(concern, how)].slice(0, Math.max(room, 0));
  }

  /** Where the objects of each type stand along its lifecycle, in the order given. */
  private stages(concern: ReturnType<Briefing['byConcern']>, how: string): Answer[] {
    const { store, hides } = this.source;
    const staged = concern.map((c) => ({ ...c, dimension: lifecycleDimension(store, c.type) })).filter((s) => s.objects.length > 1 && s.dimension && !hides(s.dimension));
    return staged.flatMap((s) => {
      const spread = this.spread(s.objects, { steps: [`<${s.dimension}>`], types: [], ends: [s.type], property: s.dimension! });
      if (!spread.parts!.some((p) => p.key !== 'none')) return [];
      const labels = typeLabels(store, s.type);
      const plural = inText(labels.pluralLabel);
      return [{ ...this.figure(`stages-${keyOf(s.type)}`, 'shape', 'spread', `Where do the ${plural} stand?`, `The ${plural} ${how}, by ${inText(this.source.labelOf(s.dimension!))}.`, this.inOrder(s.objects)), ...labels, ...spread, reads: JSON.stringify(['spread', s.type, s.dimension]) }];
    });
  }

  private waitingForPerson(tasks: OpenTask[], comment: string): Answer[] {
    const mine = [...new Set(tasks.filter((t) => t.mine).map((t) => t.object))];
    return mine.length ? [{ ...this.figure('waiting', 'specifics', 'list', 'What waits for you here?', comment, mine), ...this.few(mine) }] : [];
  }

  /**
   * What each reference briefing asks of any object (platform spec 3.3, Reference briefings). None names a type:
   * everything comes from what the ontology says the object contains, is part of, and is referred to by.
   */
  private reference(): Promise<Answer[]> {
    return { HoldsWork: () => this.holdsWork(), MovesAlong: () => this.movesAlong(), IsReliedOn: () => this.isReliedOn() }[this.kind]();
  }

  /**
   * Holds work: how it is, then how its parts are spread by stage, which part holds the most work, how they divide, and
   * what waits for the person. Someone who works on a type here sees that type in depth; anyone else sees more types.
   */
  private async holdsWork(): Promise<Answer[]> {
    const tasks = await this.openTasks();
    const waiting = new Set(tasks.map((t) => t.object));
    const mine = new Set(tasks.filter((t) => t.mine).map((t) => t.object));
    const concern = this.byConcern(waiting);
    const answers = this.signs(tasks, concern, 'this contains', TIER_LIMIT.vitalSigns);
    const work = this.whichPart(mine.size ? mine : waiting, mine.size > 0);
    const [first, ...rest] = this.stages(concern, 'this contains');
    const divided = this.divided(concern, 'this contains');
    const inDepth = Boolean(concern[0]?.works);
    answers.push(...[...(first ? [first] : []), ...(inDepth ? [...work, ...divided, ...rest] : [...rest.slice(0, 1), ...work, ...divided])].slice(0, TIER_LIMIT.shape));
    if (!mine.size && waiting.size) answers.push({ ...this.figure('open', 'specifics', 'list', 'What is still open here?', 'What this contains that still has a task open, in To do’s order.', []), ...this.few([...waiting]), count: waiting.size });
    return [...answers, ...this.waitingForPerson(tasks, 'What this contains that has a task open to you, in To do’s order.')];
  }

  /** Which part holds the most of this work, the person's own or everyone's, where one stands out. */
  private whichPart(work: Set<string>, yours: boolean): Answer[] {
    const byPart = new Map<string, string[]>();
    for (const o of work) {
      const { part } = this.contained().get(o)!;
      byPart.set(part, [...(byPart.get(part) ?? []), o]);
    }
    // Where parts are what waits, each holds one and none stands out.
    if (byPart.size < 2 || ![...byPart.values()].some((v) => v.length > 1)) return [];
    const parts = [...byPart].sort((a, b) => b[1].length - a[1].length || this.source.labelOf(a[0]).localeCompare(this.source.labelOf(b[0]), undefined, { numeric: true }));
    return [{
      ...this.figure('parts', 'shape', 'spread', yours ? 'Which part holds the most of your work?' : 'Which part holds the most work?', `What ${yours ? 'has a task open to you' : 'still has a task open'}, by the part of this it is in.`, this.inOrder([...work])),
      parts: parts.map(([p, v]) => ({ key: keyOf(p), ...this.named(p), count: v.length })), ordered: false, partsBehind: new Map(parts.map(([p, v]) => [keyOf(p), v])),
    }];
  }

  /**
   * Moves along: how long until its deadline or past it, how long it has been at this stage, and what is behind it. Who
   * holds its next step is said in the person's move. What it contains, if anything, is counted as Holds work counts it.
   */
  private async movesAlong(): Promise<Answer[]> {
    const { store, hides, reaches, ends } = this.source;
    const answers: Answer[] = [];
    const days = (key: string, label: string, comment: string, found: Partial<Answer>) => answers.push({ ...this.figure(key, 'vitalSigns', 'days', label, comment, []), opens: false, ...found });
    const own = await this.ownTasks();
    const due = own.length ? this.q(`SELECT ?p ?date WHERE { VALUES ?o { <${this.object}> } ?o ?p ?date . ${DEADLINE_HOLDS} } ORDER BY ?date`).find((r) => !hides(r.p)) : undefined;
    if (due) {
      const found = await this.daysTo(due.date.slice(0, 10), true);
      days('due', found.health ? 'Days overdue' : 'Days until due', `The days ${found.health ? 'since' : 'until'} its ${inText(this.source.labelOf(due.p))}.`, { ...found, reads: `days ${due.p}` });
    }
    const dimension = lifecycleDimension(store, this.type);
    const stage = dimension && !hides(dimension) ? this.daysAtStage() : undefined;
    if (stage) days('stage', 'Days at this stage', `The days since its ${inText(this.source.labelOf(dimension!))} last changed.`, { ...stage, reads: 'days ' });

    const tasks = await this.openTasks();
    const waiting = new Set(tasks.map((t) => t.object));
    const concern = this.byConcern(waiting);
    // What it is worth is its own: nothing is counted for it, so it opens nothing.
    for (const n of this.source.numbersOf([this.object], this.type).filter((x) => x.addsUp).slice(0, AMOUNTS)) {
      answers.push({ ...this.figure(`own-${keyOf(n.key)}`, 'vitalSigns', 'amount', n.label, `Its ${inText(n.label)}, as recorded.`, []), count: 1, opens: false, amount: { total: n.held[this.object], ...(n.unit ? { unit: n.unit } : {}) } });
    }
    answers.push(...this.signs(tasks, concern, 'this contains', TIER_LIMIT.vitalSigns - answers.length, false));
    answers.push(...[...this.stages(concern, 'this contains').slice(0, 2), ...this.divided(concern, 'this contains')].slice(0, TIER_LIMIT.shape));

    const from = ends(this.type).filter((e) => (e.kind === 'partOf' || (e.kind === 'related' && e.direction === 'out')) && reaches(e.type) && !hides(e.relationship));
    const behind = [...new Set(from.flatMap((e) => {
      const link = e.direction === 'out' ? `<${this.object}> <${e.relationship}> ?o` : `?o <${e.relationship}> <${this.object}>`;
      return this.q(`SELECT ?o WHERE { ${link} . ?o a <${e.type}> } ORDER BY ?o`).map((r) => r.o);
    }))].filter((o) => o !== this.object && this.source.visible(o));
    answers.push(...this.waitingForPerson(tasks, 'What this contains that has a task open to you, in To do’s order.'));
    // What it is part of first, as the ontology's ends are ordered, not by deadline: these say why it exists.
    if (behind.length) answers.push({ ...this.figure('behind', 'specifics', 'list', 'What is behind it?', 'What this is part of, and what it refers to.', behind), objects: behind.slice(0, FEW).map((o) => this.source.summary(o)) });
    return answers;
  }

  /** Is relied on: how much refers to it, how much of that is open, of which types, and what changed among them. */
  private async isReliedOn(): Promise<Answer[]> {
    const { store, hides } = this.source;
    const referring = this.referring();
    if (!referring.size) return [];
    const all = this.inOrder([...referring.keys()]);
    const types = [...new Set(referring.values())];
    const tasks = await this.openTasks();
    const waiting = new Set(tasks.map((t) => t.object));
    const answers = [this.figure('all', 'vitalSigns', 'count', 'Relied on by', 'What refers to this.', all)];
    const worked = types.some((t) => this.q(`SELECT ?m WHERE { ?m a p:Method ; p:appliesTo <${t}> FILTER NOT EXISTS { ?m p:onDemand true } FILTER NOT EXISTS { ?m p:onSet true } } LIMIT 1`).length);
    if (worked) answers.push({ ...this.figure('open', 'vitalSigns', 'share', 'Still open', 'What refers to this that still has a task open.', this.inOrder([...waiting])), whole: { count: all.length } });
    const concern = this.byConcern(waiting);
    answers.push(...this.signs(tasks, concern, 'that refer to this', TIER_LIMIT.vitalSigns - answers.length, false));

    if (types.length > 1) {
      const byType = types.map((t) => ({ t, of: all.filter((o) => referring.get(o) === t) })).sort((a, b) => b.of.length - a.of.length);
      const parts = byType.map(({ t, of }) => ({ key: keyOf(t), label: typeLabels(store, t)[of.length === 1 ? 'typeLabel' : 'pluralLabel'], count: of.length }));
      answers.push({ ...this.figure('types', 'shape', 'spread', 'What relies on it?', 'What refers to this, by type.', all), parts, ordered: false, partsBehind: new Map(byType.map(({ t, of }) => [keyOf(t), of])) });
    }
    const dimensions = types.flatMap((t) => lifecycleDimension(store, t) ?? []).filter((d) => !hides(d));
    const changes = this.changes(all, dimensions);
    const { objects, ...weeks } = this.overTime(changes, 'week');
    if (objects.length) answers.push({ ...this.figure('changes', 'shape', 'overTime', 'When did they change?', `What refers to this and moved to another stage, by week, over the last ${PERIODS} weeks.`, this.inOrder(objects)), ...weeks });
    answers.push(...[...this.stages(concern, 'that refer to this').slice(0, 1), ...this.divided(concern, 'that refer to this')].slice(0, TIER_LIMIT.shape - answers.filter((a) => a.tier === 'shape').length));

    answers.push(...this.waitingForPerson(tasks, 'What refers to this that has a task open to you, in To do’s order.'));
    const latest = [...new Set([...changes].reverse().map((c) => c.o))];
    if (latest.length) answers.push({ ...this.figure('latest', 'specifics', 'list', 'What changed last?', 'What refers to this and moved to another stage, the latest first.', latest), objects: latest.slice(0, FEW).map((o) => this.source.summary(o)) });
    return answers;
  }

  // ---------------------------------------------------------------- the overview

  /** Every figure of the person's briefings, tier by tier, each reading once. */
  private answers(): Promise<Answer[]> {
    return (this.answered ??= (async () => {
      const all: Answer[] = [];
      const [reads, keys] = [new Set<string>(), new Set<string>()];
      for (const b of this.inForce) {
        const found = b.reference ? await this.reference() : (await Promise.all(b.questions.map((q) => (q.reading === 'days' ? this.answerDays(q) : this.answer(q))))).filter((a) => a !== undefined);
        for (const a of found) {
          if (reads.has(a.reads) || keys.has(a.key)) continue;
          reads.add(a.reads);
          keys.add(a.key);
          all.push(a);
        }
      }
      return all;
    })());
  }

  /** What waits here: the person's own work by task, and others' by who holds it, each with its objects. */
  private async work(): Promise<{ mine: (BriefingWork & { behind: string[] })[]; held: (BriefingHeld & { behind: string[] })[] }> {
    const tasks = await this.openTasks();
    const [mine, held] = [new Map<string, OpenTask[]>(), new Map<string, Set<string>>()];
    const put = (role: string, object: string) => held.set(role, (held.get(role) ?? new Set()).add(object));
    // An object someone can move, the person included, does not wait for nobody.
    const moves = new Set(tasks.filter((t) => t.mine || t.roles.length).map((t) => t.object));
    for (const t of tasks) {
      if (t.mine) mine.set(`${t.method} ${t.type}`, [...(mine.get(`${t.method} ${t.type}`) ?? []), t]);
      for (const role of t.roles) put(role, t.object);
      if (!moves.has(t.object)) put('', t.object);
    }
    return {
      mine: [...mine.values()]
        .map((of) => ({ key: `move-${keyOf(of[0].method)}-${keyOf(of[0].type)}`, method: of[0].method, label: of[0].label, ...typeLabels(this.source.store, of[0].type), count: of.length, behind: this.inOrder(of.map((t) => t.object)) }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      held: [...held]
        .map(([role, objects]) => ({ key: role ? `held-${keyOf(role)}` : 'held', ...(role ? { role: this.source.labelOf(role) } : {}), count: objects.size, behind: this.inOrder([...objects]) }))
        // What nobody may move comes last, after those who can be asked.
        .sort((a, b) => Number(!a.role) - Number(!b.role) || b.count - a.count || (a.role ?? '').localeCompare(b.role ?? '')),
    };
  }

  /** Whom the object's next step waits for, in running text. */
  private waitsFor(own: OpenTask[]): string {
    if (!own.length) return 'no task is open on it now';
    if (own.some((t) => t.mine)) return 'waiting for you';
    const roles = [...new Set(own.flatMap((t) => t.roles))].map((r) => this.source.labelOf(r)).sort((a, b) => a.localeCompare(b));
    if (!roles.length) return 'waiting, with nobody who may take its next step';
    return `waiting for the ${roles.length > 1 ? `${roles.slice(0, -1).join(', ')} or ${roles.at(-1)}` : roles[0]}`;
  }

  /** The rules' verdict: the worst health among the vital signs and which have it, or else what waits here. */
  private verdict(signs: Answer[], mine: number, held: number, own?: OpenTask[]): BriefingView['verdict'] {
    const rated = signs.filter((s) => s.health);
    const health = (['at risk', 'watch', 'on track'] as const).find((h) => rated.some((s) => s.health === h));
    const worst = health && health !== 'on track' ? joined(rated.filter((s) => s.health === health).map((s) => s.said ?? countedAs(s))) : undefined;
    const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
    // What moves along is judged by its next step: who it waits for, and how long it has.
    if (own) {
      const due = signs.find((s) => s.on?.label === 'due');
      const left = due && !worst ? `, due ${due.count === 0 ? 'today' : `in ${due.count} ${due.count === 1 ? 'day' : 'days'}`}` : '';
      return { ...(health ? { health } : {}), sentence: sentence(`${worst ? `${worst}, ` : ''}${this.waitsFor(own)}${left}`) };
    }
    if (health === 'on track') return { health, sentence: 'Nothing here is on watch or at risk.' };
    if (worst) return { health, sentence: sentence(worst) };
    if (this.kind === 'IsReliedOn') {
      const [all, open] = [this.referring().size, mine || held];
      if (!all) return { sentence: 'Nothing you can see relies on it yet.' };
      return { sentence: `${all} ${all === 1 ? 'object relies' : 'objects rely'} on it${open ? `, and ${mine ? `${mine} of them ${mine === 1 ? 'waits' : 'wait'} for you` : `${held} of them ${held === 1 ? 'waits' : 'wait'} for others`}` : ''}.` };
    }
    const waits = (n: number) => `${n} ${n === 1 ? 'object here waits' : 'objects here wait'}`;
    if (mine) return { sentence: `${waits(mine)} for you.` };
    if (held) return { sentence: `${waits(held)} for others.` };
    return { sentence: 'Nothing here waits for you.' };
  }

  /** The briefing as the overview draws it, and every object counted for it. */
  async view(): Promise<{ view: Omit<BriefingView, 'briefings' | 'scoped' | 'refused'>; counted: string[] }> {
    const answers = await this.answers();
    const work = await this.work();
    const own = this.kind === 'MovesAlong' ? await this.ownTasks() : undefined;
    const shown = ({ tier: _t, reads: _r, behind: _b, partsBehind: _p, said: _s, ...figure }: Answer): BriefingFigure => figure;
    const tier = (name: BriefingTier): BriefingFigures => {
      const all = answers.filter((a) => a.tier === name).map(shown);
      return { shown: all.slice(0, TIER_LIMIT[name]), more: all.slice(TIER_LIMIT[name]) };
    };
    const bare = <T extends { behind: string[] }>({ behind: _b, ...rest }: T) => rest;
    const objects = (items: { behind: string[] }[]) => new Set(items.flatMap((i) => i.behind)).size;
    return {
      view: {
        verdict: this.verdict(answers.filter((a) => a.tier === 'vitalSigns'), objects(work.mine), objects(work.held), own),
        yourMove: { ...(own?.length ? { next: own.map((t) => ({ label: t.label, mine: t.mine, roles: t.roles.map((r) => this.source.labelOf(r)) })) } : {}), mine: work.mine.map(bare), held: work.held.map(bare) },
        vitalSigns: tier('vitalSigns'),
        shape: tier('shape'),
        specifics: tier('specifics'),
      },
      counted: [...new Set([...answers.flatMap((a) => a.behind), ...work.mine.flatMap((w) => w.behind), ...work.held.flatMap((w) => w.behind)])],
    };
  }

  /** What a figure, one of its parts, or a kind of work counts: its name, what it is, and exactly its objects, in order. */
  async behind(key: string, part?: string): Promise<{ label: string; comment: string; objects: string[] } | undefined> {
    if (/^(move-|held)/.test(key)) {
      const { mine, held } = await this.work();
      const move = mine.find((w) => w.key === key);
      const other = held.find((w) => w.key === key);
      if (part || !(move ?? other)) return undefined;
      if (move) return { label: move.label, comment: `The ${inText(move.pluralLabel)} here with this task open to you.`, objects: move.behind };
      if (other!.role) return { label: `Held by ${other!.role}`, comment: `What is here with a task open to the ${other!.role}.`, objects: other!.behind };
      return { label: 'Held by nobody', comment: 'What is here with a task open that nobody may do.', objects: other!.behind };
    }
    const answer = (await this.answers()).find((a) => a.key === key);
    if (!answer?.opens) return undefined;
    if (!part) return { label: answer.label, comment: answer.comment, objects: answer.behind };
    const objects = answer.partsBehind.get(part);
    const named = answer.parts?.find((p) => p.key === part);
    return objects && named && { label: `${answer.label} ${named.label}`, comment: answer.comment, objects: this.inOrder(objects) };
  }
}
