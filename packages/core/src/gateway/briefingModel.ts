import type { BriefingMaterial, DraftQuestion, NamedPath } from '../ontology/briefingDraft';
import { DRAFT_LIMITS, TIER_READINGS } from '../ontology/briefingDraft';
import { TIER_LIMIT } from '../ontology/briefings';

/**
 * A briefing drafted by a connected model (platform spec 3.3, Briefings, Drafted by a model, approved by a person).
 * Browser-safe: what the model is given, and how what it answers becomes a draft. It is given the ontology in the
 * ontology's own words, how many objects each path reaches and how the role uses its briefing, never a record, and can name nothing else.
 */

/** A question as the model reads and writes it: every term by the short name it was given, every path by its steps' names. */
export interface WrittenQuestion {
  tier: string;
  label: string;
  comment: string;
  why: string;
  reading: string;
  metric?: string;
  type?: string;
  /** Empty for the objects contained, however deep. */
  along?: string;
  states?: string[];
  pastDue?: string;
  number?: string;
  numberAsOf?: string;
  outOf?: string;
  spreadBy?: string;
  changedTo?: string[];
  onDate?: string;
  period?: string;
  watchAt?: number;
  riskAt?: number;
  moreIsBetter?: boolean;
}

interface Term {
  name: string;
  label: string;
}
interface Path {
  path: string;
  label: string;
}

/** What the briefing may be made from, as the model reads it. */
export interface WrittenMaterial {
  type: Term & { description?: string; stage?: string; numbers: Term[]; dates: Term[]; wholes: Path[] };
  role: { label: string; description?: string };
  metrics: (Term & { description?: string; type: string; watchedByTheRole: boolean })[];
  types: (Term & { description?: string; ways: (Path & { objects: number })[]; states: { label: string; values: Term[] }[]; dates: Term[]; spreads: Path[]; methods: string[] })[];
}

export interface BriefingRequest {
  material: WrittenMaterial;
  /** What an expert would look at first in an object of this kind. */
  reference: { label: string; guidance: string };
  /** The role's own briefing in use now, when it has one. */
  inUse?: { guidance: string; questions: WrittenQuestion[] };
  /**
   * How people of the role have used the briefing they are given now, in totals over at least three of them: in how many
   * visits each figure was opened, and which types of object they went on to ask about.
   */
  use?: { visits: number; figures: { label: string; visitsWithSomethingToOpen: number; opened: number }[]; visitsAsking: number; askedAbout: { name: string; label: string; visits: number }[] };
  limits: { questionsInTier: Record<string, number>; readingsInTier: Record<string, string[]>; label: number; comment: number; why: number };
  /** What the model gave before that did not pass, and why, when it is asked again. */
  refused?: { guidance: string; questions: WrittenQuestion[]; problems: string[] };
  /** One question to write again, by what a person said is wrong with it: the answer is that question alone. */
  change?: { question: WrittenQuestion; said: string; others: string[] };
}

export interface WrittenBriefing {
  guidance: string;
  questions: WrittenQuestion[];
  /** The model, as the provider reports it. */
  model: string;
}

/** A connected model that drafts briefings, through its adapter (platform spec 3.4, Connected models). */
export interface BriefingModel {
  readonly model: string;
  write(request: BriefingRequest): Promise<WrittenBriefing>;
}

/** The most times a model is asked for one draft: the first, and again with why it did not pass. */
export const DRAFTS_ASKED = 3;

export const DRAFTING_LIMITS: BriefingRequest['limits'] = {
  questionsInTier: { vitalSigns: TIER_LIMIT.vitalSigns, shape: TIER_LIMIT.shape, specifics: 3 },
  readingsInTier: TIER_READINGS,
  label: DRAFT_LIMITS.label,
  comment: DRAFT_LIMITS.comment,
  why: DRAFT_LIMITS.why,
};

/** Short names for the ontology's terms, each for one term: its local name, numbered where two share one. */
export class ShortNames {
  private readonly names = new Map<string, string>();
  private readonly terms = new Map<string, string>();

  short(iri: string): string {
    const known = this.names.get(iri);
    if (known) return known;
    const base = iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1).replace(/[^A-Za-z0-9_.-]/g, '-') || 'term';
    let name = base;
    for (let n = 2; this.terms.has(name); n++) name = `${base}~${n}`;
    this.names.set(iri, name);
    this.terms.set(name, iri);
    return name;
  }

  long(name: string): string | undefined {
    return this.terms.get(name.trim());
  }

  path(steps: string[]): string {
    return steps.map((s) => (s.startsWith('^') ? `^${this.short(s.slice(1))}` : this.short(s))).join(' / ');
  }

  steps(path: string): string[] | undefined {
    const steps = path.split('/').map((s) => s.trim()).filter(Boolean).map((s) => {
      const iri = this.long(s.replace(/^\^/, ''));
      return iri && `${s.startsWith('^') ? '^' : ''}${iri}`;
    });
    return steps.some((s) => !s) ? undefined : (steps as string[]);
  }
}

/** The material in the short names a model is given. */
export function writtenMaterial(m: BriefingMaterial, names: ShortNames): WrittenMaterial {
  const term = (t: { iri: string; label: string }): Term => ({ name: names.short(t.iri), label: t.label });
  const path = (p: NamedPath): Path => ({ path: names.path(p.steps), label: p.label });
  const described = (d?: string) => (d ? { description: d } : {});
  return {
    type: { ...term(m.type), ...described(m.type.description), ...(m.stage ? { stage: m.stage } : {}), numbers: m.numbers.map(term), dates: m.dates.map(term), wholes: m.wholes.map(path) },
    role: { label: m.role.label, ...described(m.role.description) },
    metrics: m.metrics.map((x) => ({ ...term(x), ...described(x.description), type: names.short(x.type), watchedByTheRole: Boolean(x.watched) })),
    types: m.types.map((t) => ({
      name: names.short(t.iri), label: t.pluralLabel, ...described(t.description),
      ways: t.ways.map((w) => ({ ...path(w), objects: w.objects })),
      states: t.states.map((s) => ({ label: s.label, values: s.values.map(term) })),
      dates: t.dates.map(term),
      spreads: t.spreads.map(path),
      methods: t.methods,
    })),
  };
}

const set = <T extends object>(of: T): T => Object.fromEntries(Object.entries(of).filter(([, v]) => v !== undefined)) as T;

/** A draft's question in the short names a model is given. */
export function writtenQuestion(q: DraftQuestion, names: ShortNames): WrittenQuestion {
  const one = (iri?: string) => (iri === undefined ? undefined : names.short(iri));
  return set({
    tier: q.tier, label: q.label, comment: q.comment, why: q.why, reading: q.reading,
    metric: one(q.metric), type: one(q.type), along: q.along && names.path(q.along), states: q.states?.map((s) => names.short(s)),
    pastDue: one(q.pastDue), number: one(q.number), numberAsOf: one(q.numberAsOf), outOf: q.outOf && names.path(q.outOf), spreadBy: q.spreadBy && names.path(q.spreadBy),
    changedTo: q.changedTo?.map((s) => names.short(s)), onDate: one(q.onDate), period: q.period, watchAt: q.watchAt, riskAt: q.riskAt, moreIsBetter: q.moreIsBetter,
  });
}

/** A question a model wrote, its names read back, not yet checked; and every name it was not given. */
export function readWritten(w: WrittenQuestion, names: ShortNames): { question: Record<string, unknown>; problems: string[] } {
  const problems: string[] = [];
  const at = `“${w.label}”`;
  const one = (name?: string) => {
    if (!name?.trim()) return undefined;
    const iri = names.long(name);
    if (!iri) problems.push(`${at} names ${name.trim().slice(0, 80)}, which it was not given`);
    return iri;
  };
  const path = (steps?: string) => {
    if (!steps?.trim()) return undefined;
    const found = names.steps(steps);
    if (!found) problems.push(`${at} follows ${steps.trim().slice(0, 120)}, which it was not given`);
    return found;
  };
  const many = (all?: string[]) => all?.map(one).filter((x) => x !== undefined);
  const question = set({
    tier: w.tier, label: w.label, comment: w.comment, why: w.why, reading: w.reading,
    metric: one(w.metric), type: one(w.type), along: path(w.along), states: many(w.states), pastDue: one(w.pastDue), number: one(w.number), numberAsOf: one(w.numberAsOf),
    outOf: path(w.outOf), spreadBy: path(w.spreadBy), changedTo: many(w.changedTo), onDate: one(w.onDate), period: w.period || undefined, watchAt: w.watchAt, riskAt: w.riskAt, moreIsBetter: w.moreIsBetter,
  });
  return { question, problems };
}
