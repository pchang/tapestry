import type { ListAttribute, ListStatistic, ListSummary, ObjectSummary } from './gateway';

/**
 * Lists of objects (spec 5.2): which attributes a list can be narrowed by, and the statistics that describe one of a single
 * type. Pure: the gateway reads what the principal may read of each object, and this chooses among it.
 */

export const NO_VALUE = 'none';
/** The most objects a list that is described or summarized may hold. */
export const MAX_LISTED = 5000;
/** A list of fewer objects has no summary: the objects say it better. */
export const FEWEST_SUMMARIZED = 5;
/** The most statistics a summary has. */
const MOST_STATISTICS = 4;
/** An attribute offered only for want of a better one has at most this many values, so its menu can still be read. */
const MOST_WIDER_VALUES = 30;
/** The share of the listed objects past which one value is nearly every object's, or nearly every object has its own. */
const NEARLY_EVERY = 0.9;
/** Past this many values, an attribute describes a list only when each has more than three objects or so: fewer is a list, not a spread. */
const FEW_VALUES = 6;
const OBJECTS_EACH = 3;

export const ATTENTION = 'attention';
/** What needs attention, the most pressing first. */
export const ATTENTION_VALUES = { overdue: 'overdue', due: 'due within 7 days', urgent: 'urgent' } as const;
export const DUE_WITHIN_DAYS = 7;

/** What the listed objects hold for one attribute, before it is known whether it is worth offering. */
export interface HeldAttribute {
  key: string;
  label: string;
  /** Each value's label, by value. */
  values: Map<string, string>;
  held: Record<string, string[]>;
  /** The values in the ontology's order, when it gives one. */
  order?: string[];
}

/** A number the listed objects hold, by object. */
export interface HeldNumber {
  key: string;
  label: string;
  unit?: string;
  /** Whether its total means something (`p:addsUp`). */
  addsUp?: true;
  held: Record<string, number>;
}

const counts = (a: HeldAttribute) => {
  const by = new Map<string, number>();
  for (const values of Object.values(a.held)) for (const v of values) by.set(v, (by.get(v) ?? 0) + 1);
  return [...by.values()];
};
const without = (a: HeldAttribute, objects: { iri: string }[]) => objects.filter((o) => !a.held[o.iri]?.length);
/** Whether the objects differ in an attribute: more than one value among them, having none being one too. */
const differs = (a: HeldAttribute, objects: { iri: string }[]) => a.values.size + (without(a, objects).length ? 1 : 0) > 1;
/** Whether an attribute tells groups of the objects apart: they differ in it, and at least two share a value. */
const groups = (a: HeldAttribute, objects: { iri: string }[]) => differs(a, objects) && Math.max(...counts(a)) > 1;

/** The first letter of each object's title: what every list can be narrowed by, when its objects have nothing else in common. */
function initials(objects: ObjectSummary[]): HeldAttribute {
  const values = new Map<string, string>();
  const held: Record<string, string[]> = {};
  for (const o of objects) {
    const first = [...o.title.trim()][0]?.toLocaleUpperCase('en') ?? '–';
    values.set(first, first);
    held[o.iri] = [first];
  }
  return { key: 'title:initial', label: 'Title starts with', values, held };
}

/**
 * What a list offers to be narrowed by (spec 5.2, Narrowing a list). The usual attributes, where they tell groups of its
 * objects apart. Where none does, so that no list is without any, the first of these that has something: the wider ones that
 * do; the usual ones the objects differ in at all; the first letter of their titles; and whatever they all have.
 */
export function offered(objects: ObjectSummary[], usual: HeldAttribute[], wider: () => HeldAttribute[]): HeldAttribute[] {
  // Something needing attention is worth finding even when it is only one object.
  const telling = usual.filter((a) => (a.key === ATTENTION ? a.values.size > 0 && differs(a, objects) : groups(a, objects)));
  if (telling.length || !objects.length) return telling;
  const readable = (a: HeldAttribute) => a.values.size > 0 && a.values.size <= MOST_WIDER_VALUES;
  const byInitial = initials(objects);
  return (
    [
      () => wider().filter((a) => readable(a) && groups(a, objects)),
      () => usual.filter((a) => readable(a) && differs(a, objects)),
      () => (differs(byInitial, objects) ? [byInitial] : []),
      () => usual.filter(readable),
    ]
      .map((choose) => choose())
      .find((found) => found.length) ?? [byInitial]
  );
}

/** The attributes as they are given: values in order, those without one as None, and ends that share a name told apart. */
export function described(objects: ObjectSummary[], attributes: HeldAttribute[]): ListAttribute[] {
  // A relationship end is named for the type it reaches, and by the relationship too where two reach the same type.
  const reaching = attributes.map((a) => a.label.split('\u0000')[0]);
  return attributes.map((a) => {
    const [name, relationship] = a.label.split('\u0000');
    const values = [...a.values].map(([value, label]) => ({ value, label }));
    values.sort((x, y) => (a.order ? a.order.indexOf(x.value) - a.order.indexOf(y.value) : x.label.localeCompare(y.label, undefined, { numeric: true })));
    const none = without(a, objects);
    return {
      key: a.key,
      label: relationship && reaching.filter((r) => r === name).length > 1 ? `${name} (${relationship})` : name[0].toUpperCase() + name.slice(1),
      ...(a.order ? { ordered: true } : {}),
      values: [...values, ...(none.length ? [{ value: NO_VALUE, label: 'None' }] : [])],
      held: { ...a.held, ...Object.fromEntries(none.map((o) => [o.iri, [NO_VALUE]])) },
    };
  });
}

/** How evenly an attribute divides the objects: 1 when every value has as many, near 0 when one has nearly all. */
function evenness(sizes: number[]): number {
  const total = sizes.reduce((sum, n) => sum + n, 0);
  return -sizes.reduce((sum, n) => sum + (n / total) * Math.log(n / total), 0) / Math.log(sizes.length);
}

/** The middle value: the median, halfway between the two in the middle when there is an even number. */
export function middle(sorted: number[]): number {
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2;
}

function amountOf(n: HeldNumber, objects: { iri: string }[]): ListStatistic['amount'] {
  const found = objects.flatMap((o) => (n.held[o.iri] === undefined ? [] : [n.held[o.iri]])).sort((a, b) => a - b);
  return { count: found.length, ...(found.length ? { lowest: found[0], middle: Number(middle(found).toPrecision(12)), highest: found.at(-1)! } : {}), ...(n.unit ? { unit: n.unit } : {}) };
}

/**
 * The summary of a list (spec 5.2, Summary of a list). Which statistics it has comes from the whole list, so they stay the
 * same while it is narrowed; their figures are of the objects shown.
 */
export function summarize(objects: ObjectSummary[], shown: ReadonlySet<string>, attributes: ListAttribute[], numbers: HeldNumber[]): ListSummary | null {
  if (objects.length < FEWEST_SUMMARIZED || new Set(objects.map((o) => o.type)).size > 1) return null;
  const spread = (a: ListAttribute, kind: ListStatistic['kind']): ListStatistic => {
    const sizes = (value: string, of: (o: ObjectSummary) => boolean) => objects.filter((o) => of(o) && a.held[o.iri]?.includes(value)).length;
    // Longest first by the whole list, so a part keeps its place while the list is narrowed.
    const values = a.ordered ? a.values : [...a.values].sort((x, y) => Number(x.value === NO_VALUE) - Number(y.value === NO_VALUE) || sizes(y.value, () => true) - sizes(x.value, () => true));
    return {
      kind,
      key: a.key,
      label: a.label,
      ...(a.ordered && kind !== 'attention' ? { ordered: true } : {}),
      parts: values.filter((v) => kind !== 'attention' || v.value !== NO_VALUE).map((v) => ({ value: v.value, label: v.label, count: sizes(v.value, (o) => shown.has(o.iri)) })),
    };
  };
  const lifecycle = objects.find((o) => o.lifecycle)?.lifecycle?.dimension;
  const isLifecycle = (a: ListAttribute) => a.key === `state:${lifecycle}`;
  // For a number most of the objects have, and that differs among them: the one the most have.
  const amount = numbers
    .filter((n) => Object.keys(n.held).length > objects.length / 2 && new Set(Object.values(n.held)).size > 1)
    .sort((a, b) => Object.keys(b.held).length - Object.keys(a.held).length)[0];
  const telling = attributes
    .filter((a) => !isLifecycle(a) && a.key !== ATTENTION && a.key !== 'title:initial')
    .map((a) => ({ a, sizes: a.values.map((v) => objects.filter((o) => a.held[o.iri]?.includes(v.value)).length) }))
    .filter(({ sizes }) => sizes.length > 1 && Math.max(...sizes) < objects.length * NEARLY_EVERY && sizes.length < objects.length * NEARLY_EVERY && (sizes.length <= FEW_VALUES || sizes.length * OBJECTS_EACH < objects.length))
    .sort((x, y) => evenness(y.sizes) - evenness(x.sizes));
  const statistics = [
    ...attributes.filter(isLifecycle).map((a) => spread(a, 'lifecycle')),
    ...attributes.filter((a) => a.key === ATTENTION).map((a) => spread(a, 'attention')),
    ...(amount ? [{ kind: 'amount' as const, key: amount.key, label: amount.label, amount: amountOf(amount, objects.filter((o) => shown.has(o.iri))) }] : []),
    ...telling.map(({ a }) => spread(a, 'spread')),
  ].slice(0, MOST_STATISTICS);
  return statistics.length ? { of: objects.length, count: objects.filter((o) => shown.has(o.iri)).length, statistics } : null;
}
