import type { ListAttribute, ObjectSummary } from '../data/client';
import { counted, inText } from './words';

/**
 * Narrowing a list (platform spec 5.2; design system spec 4.3, Narrowing the list): by the attributes the gateway finds in
 * the listed objects, and by what was asked of them. Pure, so the view and its tests share it.
 */

/** The field Filter's values set, the one Ask about these is typed in, and the one that holds what was asked. */
export const LIST_FILTER_FIELD = 'listFilter';
export const LIST_ASK_FIELD = 'listAsk';
export const LIST_ASKED_FIELD = 'listAsked';

/** One attribute's value as Filter's field holds it: no spaces, so several can share the field. */
export const token = (attribute: string, value: string) => `${encodeURIComponent(attribute)}=${encodeURIComponent(value)}`;

/** What a question asked of the list found, and what was said about it. */
export interface Asked {
  question: string;
  /** The objects that fit, or none given when it did not narrow the list: nothing fits, or it could not be answered. */
  found?: ReadonlySet<string>;
  /** Why each was found, by object. */
  matched: Record<string, string>;
  /** The answer, or why there is none, a line each. */
  said: string[];
  /** What answered it, or why the question was only searched. */
  by?: string;
}

export interface Narrowing {
  attributes: ListAttribute[];
  /** The chosen values' tokens. */
  chosen: ReadonlySet<string>;
  asked?: Asked;
  asking: boolean;
  /** Whether questions can be asked of the list. */
  askable: boolean;
}

const chosenIn = (n: Narrowing, a: ListAttribute) => a.values.filter((v) => n.chosen.has(token(a.key, v.value)));
const holds = (a: ListAttribute, object: string, values: { value: string }[]) => values.some((v) => a.held[object]?.includes(v.value));

/** Whether an object is still in the list: any chosen value within an attribute, every attribute together, and what was asked. */
function stays(n: Narrowing, object: string, except?: ListAttribute): boolean {
  if (n.asked?.found && !n.asked.found.has(object)) return false;
  return n.attributes.every((a) => {
    if (a === except) return true;
    const values = chosenIn(n, a);
    return !values.length || holds(a, object, values);
  });
}

export const isNarrowed = (n: Narrowing | undefined) => Boolean(n && (n.asked?.found || n.attributes.some((a) => chosenIn(n, a).length)));

export const narrowed = <T extends { iri: string }>(objects: T[], n: Narrowing | undefined): T[] => (n && isNarrowed(n) ? objects.filter((o) => stays(n, o.iri)) : objects);

/** Filter's groups: each attribute with its values, and how many objects each has given the other choices. */
export function filterGroups(objects: { iri: string }[], n: Narrowing) {
  return n.attributes.map((a) => {
    const others = objects.filter((o) => stays(n, o.iri, a));
    return { label: a.label, values: a.values.map((v) => ({ token: token(a.key, v.value), label: v.label, count: others.filter((o) => holds(a, o.iri, [v])).length })) };
  });
}

/** The chosen values, each named with its attribute, such as "Status: open". */
export const chosenValues = (n: Narrowing) => n.attributes.flatMap((a) => chosenIn(n, a).map((v) => ({ token: token(a.key, v.value), label: `${a.label}: ${v.label}` })));

const oneType = (objects: ObjectSummary[]) => (new Set(objects.map((o) => o.type)).size === 1 ? objects[0] : undefined);

/** What the listed objects are called together: their type's plural name, or "objects" when they are of several. */
export const pluralOf = (objects: ObjectSummary[]) => {
  const only = oneType(objects);
  return only ? inText(only.pluralLabel) : 'objects';
};

/** "3 of 26 safety cases". */
export const shownOf = (shown: number, objects: ObjectSummary[]) => {
  const only = oneType(objects);
  return `${shown} of ${counted(objects.length, only?.typeLabel ?? 'object', only?.pluralLabel ?? 'objects')}`;
};
