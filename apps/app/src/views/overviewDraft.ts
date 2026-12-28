import type { BriefingMaterial, NamedPath } from '@pablo/core/ontology/briefingDraft';
import { DRAFT_TIERS, TIER_READINGS } from '@pablo/core/ontology/briefingDraft';
import { TIER_LIMIT } from '@pablo/core/ontology/briefings';
import type { BriefingDraft, DraftQuestion } from '../data/client';
import { inText } from './words';

/**
 * Changing a draft of how a role is briefed, by hand (platform spec 3.3, Briefings, Written by hand). Each change gives a
 * new draft and leaves the questions it does not touch as they are. What can be chosen comes from the draft's material:
 * the gateway checks every draft again, whatever is chosen here.
 */

export type DraftTier = DraftQuestion['tier'];
export type DraftReading = DraftQuestion['reading'];

/** A path as a field holds it: its steps, or the way through what the object contains. */
export const CONTAINED = 'contained';
export const pathValue = (steps?: string[]) => (steps?.length ? steps.join(' ') : CONTAINED);
const stepsOf = (value: string) => (!value || value === CONTAINED ? undefined : value.split(' '));

const only = <T extends object>(of: T): T => Object.fromEntries(Object.entries(of).filter(([, v]) => v !== undefined)) as T;
const at = <T>(list: T[], index: number, value: T) => list.map((x, i) => (i === index ? value : x));

/** The draft's questions in one tier, each with its place in the draft. */
export const inTier = (draft: BriefingDraft, tier: DraftTier) => draft.questions.map((question, index) => ({ question, index })).filter((x) => x.question.tier === tier);
export const hasRoom = (draft: BriefingDraft, tier: DraftTier) => inTier(draft, tier).length < TIER_LIMIT[tier];
export { DRAFT_TIERS, TIER_READINGS };

/** Moves a question before or after its neighbor in its tier. */
export function moved(draft: BriefingDraft, index: number, by: -1 | 1): BriefingDraft {
  const places = inTier(draft, draft.questions[index].tier).map((x) => x.index);
  const other = places[places.indexOf(index) + by];
  if (other === undefined) return draft;
  return { ...draft, questions: at(at(draft.questions, index, draft.questions[other]), other, draft.questions[index]) };
}

export const without = (draft: BriefingDraft, index: number): BriefingDraft => ({ ...draft, questions: draft.questions.filter((_, i) => i !== index) });

/** What a new question in each tier starts as: what that tier asks most. */
const FIRST: Record<DraftTier, DraftReading> = { vitalSigns: 'metric', shape: 'spread', specifics: 'list' };

/** A question with nothing chosen but where it goes and how it is answered. */
const blank = (tier: DraftTier, reading: DraftReading): DraftQuestion => ({ tier, label: '', comment: '', why: '', reading, ...(reading === 'overTime' ? { period: 'month' as const } : {}) });

/** A new question at the end of a tier, and its place in the draft. */
export const withNew = (draft: BriefingDraft, tier: DraftTier): { draft: BriefingDraft; index: number } => ({ draft: { ...draft, questions: [...draft.questions, blank(tier, FIRST[tier])] }, index: draft.questions.length });

export const withQuestion = (draft: BriefingDraft, index: number, question: DraftQuestion): BriefingDraft => ({ ...draft, questions: at(draft.questions, index, question) });

const same = (value: string) => (p: NamedPath) => pathValue(p.steps) === value;

/** The type a question's objects are of, with what can be asked of them. */
export const typeOf = (q: DraftQuestion, material: BriefingMaterial) => material.types.find((t) => t.iri === q.type);

/** What a share counts, or any other question reaches, as one field holds it: a type, or a number recorded of the object. */
export const whatValue = (q: DraftQuestion) => (q.number ? `number ${q.number}` : q.type ? `type ${q.type}` : '');

/** What the days of an object, or objects over time, are counted by. */
export const CHANGES = 'changes';

/** One question with one of its fields changed. A choice that no longer fits what was chosen is taken away with it. */
export function answered(q: DraftQuestion, field: string, value: string, material: BriefingMaterial): DraftQuestion {
  const whole = () => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : undefined);
  const words = value.split(' ').filter(Boolean);
  switch (field) {
    case 'label':
    case 'comment':
    case 'why':
      return { ...q, [field]: value };
    case 'tier': {
      const tier = value as DraftTier;
      return TIER_READINGS[tier].includes(q.reading) ? { ...q, tier } : { ...reaching(blank(tier, FIRST[tier]), q), tier };
    }
    case 'reading':
      return reaching(blank(q.tier, value as DraftReading), q);
    case 'metric': {
      const metric = material.metrics.find((m) => m.iri === value);
      // Named for what it reads, unless the person has named it.
      const was = material.metrics.find((m) => m.iri === q.metric);
      const own = (now: string, before?: string) => now && now !== before;
      return only({ ...q, metric: metric?.iri, ...(metric && !own(q.label, was?.label) ? { label: metric.label } : {}), ...(metric && !own(q.comment, was?.description) ? { comment: metric.description ?? `${metric.label}.` } : {}) });
    }
    case 'what': {
      const [kind, iri] = [words[0], words[1]];
      const kept = { ...blank(q.tier, q.reading), label: q.label, comment: q.comment, why: q.why };
      if (kind === 'number') return only({ ...kept, number: iri, outOf: q.outOf });
      const type = material.types.find((t) => t.iri === iri);
      if (!type) return kept;
      const along = type.ways.some((w) => !w.steps.length) ? undefined : type.ways[0]?.steps;
      return only({ ...kept, type: type.iri, along, outOf: q.reading === 'share' ? q.outOf : undefined, watchAt: q.watchAt, riskAt: q.riskAt, moreIsBetter: q.moreIsBetter });
    }
    case 'along':
      return only({ ...q, along: stepsOf(value) });
    case 'outOf':
      return only({ ...q, outOf: material.wholes.some(same(value)) ? stepsOf(value) : undefined });
    case 'numberAsOf':
    case 'pastDue':
      return only({ ...q, [field]: value || undefined });
    case 'spreadBy':
      return only({ ...q, spreadBy: stepsOf(value) });
    case 'states':
    case 'changedTo':
      return only({ ...q, [field]: words.length ? words : undefined });
    case 'countedBy':
      return only({ ...q, onDate: value === CHANGES || !value ? undefined : value, changedTo: value === CHANGES ? q.changedTo : undefined, ...(q.reading === 'days' && value ? { watchAt: undefined, riskAt: undefined } : {}) });
    case 'period':
      return { ...q, period: value === 'week' ? 'week' : 'month' };
    case 'watchAt':
    case 'riskAt':
      return only({ ...q, [field]: whole() });
    case 'moreIsBetter':
      return only({ ...q, moreIsBetter: words.length ? true : undefined });
    default:
      return q;
  }
}

/** A question of another reading, about the same objects where it can be. */
function reaching(to: DraftQuestion, from: DraftQuestion): DraftQuestion {
  const words = { label: from.label, comment: from.comment, why: from.why };
  const reaches = !['metric', 'days'].includes(to.reading) && from.type;
  return only({ ...to, ...words, ...(reaches ? { type: from.type, along: from.along, states: to.reading === 'overTime' ? undefined : from.states, pastDue: to.reading === 'overTime' ? undefined : from.pastDue } : {}) });
}

/** What a question is, in a few words, under its name. */
export function saidOf(q: DraftQuestion, material: BriefingMaterial): string {
  const type = typeOf(q, material);
  const things = type ? inText(type.pluralLabel) : 'objects';
  switch (q.reading) {
    case 'metric':
      return 'A metric';
    case 'count':
      return `How many ${things}`;
    case 'share':
      return q.number ? 'A recorded number, out of another' : `How many ${things}, out of a whole`;
    case 'days':
      return q.onDate ? 'Days to or from a date' : 'Days at its stage';
    case 'spread':
      return `How ${things} are spread`;
    case 'overTime':
      return `How many ${things} each ${q.period ?? 'month'}`;
    case 'list':
      return `A list of ${things}`;
  }
}
