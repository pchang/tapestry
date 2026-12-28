import type * as oxigraph from 'oxigraph';
import { containedTypes, lifecycleDimension, TIER_LIMIT, unreadable, type BriefingInForce, type BriefingPath, type BriefingQuestion, type BriefingReading, type BriefingTier } from '../ontology/briefings';
import { typeLabels, type RelationshipEndDescription } from '../ontology/ends';
import { select } from '../ontology/ontology';
import type { ObjectSummary } from './gateway';

/**
 * Answering a briefing's questions about one object, as one person may read it (platform spec 3.3, Briefings). Every
 * figure is counted here from the graph as it is now. The gateway says what the person may read and run; nothing here
 * decides that.
 */

export type Health = 'on track' | 'watch' | 'at risk';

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
  reading: BriefingReading;
  /** The type counted, in the plural. Absent for a number the graph records. */
  pluralLabel?: string;
  typeLabel?: string;
  /** Absent only for a recorded number nobody has recorded yet. */
  count?: number;
  health?: Health;
  /** A share's whole, and what it is when it is not simply every object reached. Absent when the graph records none. */
  whole?: { count: number; label?: string };
  /** The date a recorded number was so. */
  asOf?: string;
  /** A spread's parts: in the ontology's order for states and values, the longest first for objects. */
  parts?: BriefingPart[];
  /** Whether the parts have an order of their own, as lifecycle stages do. */
  ordered?: boolean;
  /** A list's first few objects, in To do's order. */
  objects?: ObjectSummary[];
  /** False for a recorded number, which counts no objects here. */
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

/** A tier's figures: those shown, then those past the tier's limit, for someone with several roles. */
export interface BriefingFigures {
  shown: BriefingFigure[];
  more: BriefingFigure[];
}

export interface BriefingView {
  /** The briefings it came from, one for each of the person's roles, each once. */
  briefings: { label: string; version: string; role?: string; reference: boolean; adapts: string }[];
  verdict: { health?: Health; sentence: string };
  yourMove: { mine: BriefingWork[]; held: BriefingHeld[] };
  vitalSigns: BriefingFigures;
  shape: BriefingFigures;
  specifics: BriefingFigures;
  /** True when the person's assignments limit what the figures cover. */
  scoped?: boolean;
  /** Briefings that could not be used, and why, for someone who holds their owner's role. */
  refused?: { label: string; problems: string[] }[];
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
}

/** An object contained in the one briefed on, however deep, and which of its direct parts it is in or is. */
interface Contained {
  type: string;
  part: string;
}

const FEW = 5;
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
  private containedObjects?: Map<string, Contained>;
  private tasks?: Promise<OpenTask[]>;
  private answered?: Promise<Answer[]>;

  constructor(
    private readonly source: BriefingSource,
    private readonly object: string,
    private readonly type: string,
    private readonly inForce: BriefingInForce[],
  ) {}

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
        OPTIONAL { ?o ?p ?date . ?p p:isDeadline true } OPTIONAL { ?o ?d ?v . ?d a p:StateDimension . ?v p:urgency ?u } } GROUP BY ?o ?id`).map((r) => [r.o, r]),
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
    if (q.reading === 'list') return counted.length ? { ...answer, ...this.few(counted) } : undefined;
    const health = this.source.healthOf(counted.length, q.watchAt, q.riskAt, q.moreIsBetter);
    return { ...answer, ...(health ? { health } : {}) };
  }

  private readsOf(q: BriefingQuestion): string {
    if (q.metric && !q.along) return `metric ${q.metric}`;
    return JSON.stringify([q.reading, q.type, q.along?.steps, [...q.states].sort(), q.pastDue, q.number, q.outOf?.steps, q.spreadBy?.steps]);
  }

  // ---------------------------------------------------------------- the reference briefing, Holds work

  /** Tasks open on what the object contains, the person's own and others'. */
  private openTasks(): Promise<OpenTask[]> {
    if (!this.tasks) {
      const byType = new Map<string, string[]>();
      for (const [o, { type }] of this.contained()) byType.set(type, [...(byType.get(type) ?? []), o]);
      this.tasks = this.source.tasksOn(byType);
    }
    return this.tasks;
  }

  /**
   * What Holds work asks of any object (platform spec 3.3, Reference briefings): the metrics the person's roles watch,
   * within it; what in it is overdue; how its parts are spread by stage; which part holds the most work; and what waits
   * for the person. It names no type: everything comes from what the ontology says the object contains.
   */
  private async holdsWork(): Promise<Answer[]> {
    const { store, reaches, hides, ends } = this.source;
    const contained = [...containedTypes(ends, this.type, reaches).keys()].filter((t) => this.containedOf(t).length);
    const tasks = await this.openTasks();
    const waiting = new Set(tasks.map((t) => t.object));
    const figure = (key: string, tier: BriefingTier, reading: BriefingReading, label: string, comment: string, behind: string[]) =>
      ({ key: `HoldsWork-${key}`, tier, reading, label, comment, count: behind.length, behind, partsBehind: new Map<string, string[]>(), opens: true, reads: `HoldsWork ${key}` });
    const answers: Answer[] = [];

    const watched = this.source.roles.length ? this.q(`SELECT DISTINCT ?m ?label ?comment ?type WHERE { VALUES ?role { ${oneOf(this.source.roles)} } ?role p:watches ?m . ?m rdfs:label ?label ; rdfs:comment ?comment ; p:metricOf ?type } ORDER BY ?label`) : [];
    const metrics = watched.filter((m) => contained.includes(m.type)).flatMap((m) => this.answer({ key: `HoldsWork-${keyOf(m.m)}`, tier: 'vitalSigns', label: m.label, comment: m.comment, reading: 'metric', type: m.type, metric: m.m, states: [] }) ?? []);
    // Those with something to count first, since a reference briefing may find more than a tier fits.
    metrics.sort((a, b) => Number(b.count! > 0) - Number(a.count! > 0));
    const dated = [...waiting].length
      ? this.q(`SELECT DISTINCT ?o ?date ?p WHERE { VALUES ?o { ${oneOf(waiting)} } ?o ?p ?date . ?p p:isDeadline true }`).filter((r) => !hides(r.p))
      : [];
    const overdue = [...new Set(dated.filter((r) => r.date.slice(0, 10) < this.source.today).map((r) => r.o))];
    answers.push(...metrics.slice(0, dated.length ? TIER_LIMIT.vitalSigns - 1 : TIER_LIMIT.vitalSigns));
    if (dated.length) answers.push(figure('overdue', 'vitalSigns', 'count', 'Overdue', 'What this contains that is past its deadline and still has a task open.', this.inOrder(overdue)));

    const staged = contained
      .map((type) => ({ type, objects: this.containedOf(type), dimension: lifecycleDimension(store, type) }))
      .filter((s) => s.objects.length > 1 && s.dimension && !hides(s.dimension))
      .map((s) => ({ ...s, waits: s.objects.filter((o) => waiting.has(o)).length }))
      .sort((a, b) => b.waits - a.waits || b.objects.length - a.objects.length)
      .slice(0, 2);
    for (const s of staged) {
      const by = { steps: [`<${s.dimension}>`], types: [], ends: [s.type], property: s.dimension! };
      const spread = this.spread(s.objects, by);
      if (!spread.parts!.some((p) => p.key !== 'none')) continue;
      const labels = typeLabels(store, s.type);
      const plural = inText(labels.pluralLabel);
      answers.push({ ...figure(`stages-${keyOf(s.type)}`, 'shape', 'spread', `Where do the ${plural} stand?`, `The ${plural} this contains, by ${inText(this.source.labelOf(s.dimension!))}.`, this.inOrder(s.objects)), ...labels, ...spread, reads: JSON.stringify(['spread', s.type, s.dimension]) });
    }
    const byPart = new Map<string, string[]>();
    for (const o of waiting) {
      const { part } = this.contained().get(o)!;
      byPart.set(part, [...(byPart.get(part) ?? []), o]);
    }
    // Where parts are what waits, each holds one and none stands out.
    if (byPart.size > 1 && [...byPart.values()].some((v) => v.length > 1)) {
      const parts = [...byPart].sort((a, b) => b[1].length - a[1].length || this.source.labelOf(a[0]).localeCompare(this.source.labelOf(b[0]), undefined, { numeric: true }));
      answers.push({
        ...figure('parts', 'shape', 'spread', 'Which part holds the most work?', 'What still has a task open, by the part of this it is in.', this.inOrder([...waiting])),
        parts: parts.map(([p, v]) => ({ key: keyOf(p), ...this.named(p), count: v.length })), ordered: false, partsBehind: new Map(parts.map(([p, v]) => [keyOf(p), v])),
      });
    }
    const mine = [...new Set(tasks.filter((t) => t.mine).map((t) => t.object))];
    if (mine.length) answers.push({ ...figure('waiting', 'specifics', 'list', 'What waits for you here?', 'What this contains that has a task open to you, in To do’s order.', mine), ...this.few(mine) });
    return answers;
  }

  // ---------------------------------------------------------------- the overview

  /** Every figure of the person's briefings, tier by tier, each reading once. */
  private answers(): Promise<Answer[]> {
    return (this.answered ??= (async () => {
      const all: Answer[] = [];
      const [reads, keys] = [new Set<string>(), new Set<string>()];
      for (const b of this.inForce) {
        const found = b.reference ? await this.holdsWork() : b.questions.flatMap((q) => this.answer(q) ?? []);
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

  /** The rules' verdict: the worst health among the vital signs and which have it, or else what waits here. */
  private verdict(signs: Answer[], mine: number, held: number): BriefingView['verdict'] {
    const rated = signs.filter((s) => s.health);
    const health = (['at risk', 'watch', 'on track'] as const).find((h) => rated.some((s) => s.health === h));
    if (health === 'on track') return { health, sentence: 'Nothing here is on watch or at risk.' };
    if (health) {
      const text = joined(rated.filter((s) => s.health === health).map(countedAs));
      return { health, sentence: `${text.charAt(0).toUpperCase()}${text.slice(1)}.` };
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
    const shown = ({ tier: _t, reads: _r, behind: _b, partsBehind: _p, ...figure }: Answer): BriefingFigure => figure;
    const tier = (name: BriefingTier): BriefingFigures => {
      const all = answers.filter((a) => a.tier === name).map(shown);
      return { shown: all.slice(0, TIER_LIMIT[name]), more: all.slice(TIER_LIMIT[name]) };
    };
    const bare = <T extends { behind: string[] }>({ behind: _b, ...rest }: T) => rest;
    const objects = (items: { behind: string[] }[]) => new Set(items.flatMap((i) => i.behind)).size;
    return {
      view: {
        verdict: this.verdict(answers.filter((a) => a.tier === 'vitalSigns'), objects(work.mine), objects(work.held)),
        yourMove: { mine: work.mine.map(bare), held: work.held.map(bare) },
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
