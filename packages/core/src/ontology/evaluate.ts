import type { WorldDescription } from './describe';

/**
 * Scoring a proposed world description against a reference (spec/domain-studio.md, 5. The Evaluation Set): the types,
 * relationships, state values and methods it found, missed and invented. Browser-safe and deterministic: it matches by
 * label, plural and the reference's alternatives, never by a model's judgement.
 */

/** Other labels a good modeler might give a part of the reference, keyed by the reference's own label. */
export interface Alternatives {
  /** By the reference type's label. */
  types?: Record<string, string[]>;
  /** By "Type: value", the reference type's label and the state value's. */
  stateValues?: Record<string, string[]>;
  /** By "Type: method", the reference type's label and the method's. */
  methods?: Record<string, string[]>;
}

export interface PartScore {
  /** In both, by the reference's names. */
  found: string[];
  /** Only in the reference. */
  missed: string[];
  /** Only in the proposal, by its names. */
  invented: string[];
  /** Found out of the reference, 0 to 1; 1 when the reference has none. */
  recall: number;
  /** Found out of the proposal, 0 to 1; 1 when the proposal has none. */
  precision: number;
}

export interface Score {
  types: PartScore;
  relationships: PartScore;
  stateValues: PartScore;
  methods: PartScore;
}

export const PARTS = ['types', 'relationships', 'stateValues', 'methods'] as const;

/** A label as compared: lower case, single spaces, no surrounding spaces or quotes. */
export const normal = (label: string) => label.toLowerCase().replace(/[‘’'"“”]/g, '').replace(/\s+/g, ' ').trim();

function part(found: string[], missed: string[], invented: string[]): PartScore {
  const ratio = (n: number, of: number) => (of === 0 ? 1 : Math.round((n / of) * 1000) / 1000);
  return { found, missed, invented, recall: ratio(found.length, found.length + missed.length), precision: ratio(found.length, found.length + invented.length) };
}

/** Scores a nothing-found run: everything in the reference missed. */
export function scoreNothing(reference: WorldDescription): Score {
  return score(reference, {});
}

/** The parts of a description that are scored. */
export type Scored = Partial<Pick<WorldDescription, 'types' | 'relationships' | 'methods'>>;

export function score(reference: WorldDescription, proposal: Scored, alternatives: Alternatives = {}): Score {
  const refTypes = reference.types ?? [];
  const propTypes = proposal.types ?? [];

  // Types: each reference type matches at most one proposed type, by label, plural or alternative.
  const typeMatch = new Map<string, string>(); // reference label -> proposal label
  const taken = new Set<string>();
  for (const rt of refTypes) {
    const names = new Set([rt.label, rt.plural, ...(alternatives.types?.[rt.label] ?? [])].filter(Boolean).map((n) => normal(n!)));
    const pt = propTypes.find((t) => !taken.has(t.label) && (names.has(normal(t.label)) || (t.plural && names.has(normal(t.plural)))));
    if (pt) {
      typeMatch.set(rt.label, pt.label);
      taken.add(pt.label);
    }
  }
  const types = part(
    refTypes.filter((t) => typeMatch.has(t.label)).map((t) => t.label),
    refTypes.filter((t) => !typeMatch.has(t.label)).map((t) => t.label),
    propTypes.filter((t) => !taken.has(t.label)).map((t) => t.label),
  );
  const proposed = (refLabel: string) => typeMatch.get(refLabel);

  // Relationships: the same two matched types, in either direction, each used once.
  const refRels = reference.relationships ?? [];
  const propRels = [...(proposal.relationships ?? [])];
  const usedRels = new Set<number>();
  const relName = (r: { label: string; from: string; to: string }) => `${r.from} ${r.label} ${r.to}`;
  const relFound: string[] = [];
  const relMissed: string[] = [];
  for (const rr of refRels) {
    const from = proposed(rr.from);
    const to = proposed(rr.to);
    const i = from && to ? propRels.findIndex((pr, n) => !usedRels.has(n) && ((pr.from === from && pr.to === to) || (pr.from === to && pr.to === from))) : -1;
    if (i >= 0) {
      usedRels.add(i);
      relFound.push(relName(rr));
    } else relMissed.push(relName(rr));
  }
  const relationships = part(relFound, relMissed, propRels.filter((_, n) => !usedRels.has(n)).map(relName));

  // State values: within a matched type, in any of its sets of stages, by label or alternative.
  const valuesOf = (t: WorldDescription['types'][number] | undefined) => (t?.states ?? []).flatMap((s) => s.values.map((v) => v.label));
  const svFound: string[] = [];
  const svMissed: string[] = [];
  const svUsed = new Set<string>();
  for (const rt of refTypes) {
    const pt = propTypes.find((t) => t.label === proposed(rt.label));
    const offered = valuesOf(pt);
    for (const value of valuesOf(rt)) {
      const key = `${rt.label}: ${value}`;
      const names = new Set([value, ...(alternatives.stateValues?.[key] ?? [])].map(normal));
      const hit = offered.find((v) => names.has(normal(v)) && !svUsed.has(`${pt!.label}: ${v}`));
      if (hit) {
        svUsed.add(`${pt!.label}: ${hit}`);
        svFound.push(key);
      } else svMissed.push(key);
    }
  }
  const svInvented = propTypes.flatMap((t) => valuesOf(t).map((v) => `${t.label}: ${v}`)).filter((k) => !svUsed.has(k));
  const stateValues = part(svFound, svMissed, svInvented);

  // Methods: on a matched type, by label or alternative.
  const propMethods = proposal.methods ?? [];
  const mUsed = new Set<number>();
  const mFound: string[] = [];
  const mMissed: string[] = [];
  for (const rm of reference.methods ?? []) {
    const key = `${rm.on}: ${rm.label}`;
    const on = proposed(rm.on);
    const names = new Set([rm.label, ...(alternatives.methods?.[key] ?? [])].map(normal));
    const i = on ? propMethods.findIndex((pm, n) => !mUsed.has(n) && pm.on === on && names.has(normal(pm.label))) : -1;
    if (i >= 0) {
      mUsed.add(i);
      mFound.push(key);
    } else mMissed.push(key);
  }
  const methods = part(mFound, mMissed, propMethods.filter((_, n) => !mUsed.has(n)).map((m) => `${m.on}: ${m.label}`));

  return { types, relationships, stateValues, methods };
}

/** Why a set of alternatives does not fit its reference: every name it keys must be one the reference has. */
export function alternativesProblems(reference: WorldDescription, alternatives: Alternatives): string[] {
  const problems: string[] = [];
  const types = new Set((reference.types ?? []).map((t) => t.label));
  const values = new Set((reference.types ?? []).flatMap((t) => (t.states ?? []).flatMap((s) => s.values.map((v) => `${t.label}: ${v.label}`))));
  const methods = new Set((reference.methods ?? []).map((m) => `${m.on}: ${m.label}`));
  const allowed = new Set(['types', 'stateValues', 'methods']);
  for (const key of Object.keys(alternatives)) if (!allowed.has(key)) problems.push(`Alternatives: ${key} is not a part that is scored by name`);
  for (const key of Object.keys(alternatives.types ?? {})) if (!types.has(key)) problems.push(`Alternatives: the reference has no type ${key}`);
  for (const key of Object.keys(alternatives.stateValues ?? {})) if (!values.has(key)) problems.push(`Alternatives: the reference has no state value ${key}`);
  for (const key of Object.keys(alternatives.methods ?? {})) if (!methods.has(key)) problems.push(`Alternatives: the reference has no method ${key}`);
  for (const [kind, entries] of Object.entries(alternatives) as [string, Record<string, unknown>][])
    for (const [key, list] of Object.entries(entries ?? {}))
      if (!Array.isArray(list) || !list.every((n) => typeof n === 'string' && n.trim())) problems.push(`Alternatives: ${kind} ${key} must be a list of names`);
  return problems;
}

/**
 * Scoring proposed joins against reference joins (spec/domain-studio.md, 5, Joins). The domain descriptions are given,
 * so the things joined keep their names: the things declared the same match as an unordered pair of the domains' types;
 * a relationship across domains by the two types it joins, in either direction; a method across domains by the type it
 * is on and its label or alternative; a role across domains by the role and each type of another domain it reaches.
 */
export interface JoinsScore {
  same: PartScore;
  relationships: PartScore;
  methods: PartScore;
  roles: PartScore;
}

export const JOIN_PARTS = ['same', 'relationships', 'methods', 'roles'] as const;

/** The parts of joins that are scored, as a proposal may hold them. */
export interface ScoredJoins {
  same?: { first: { domain: string; type: string }; second: { domain: string; type: string } }[];
  relationships?: { label: string; from: string; to: string }[];
  methods?: { label: string; on: string }[];
  roles?: { label: string; reaches?: string[] }[];
  widens?: { role: string; reaches?: string[] }[];
}

function matchAll(reference: string[], proposal: string[]): PartScore {
  const left = [...proposal];
  const found: string[] = [];
  const missed: string[] = [];
  for (const r of reference) {
    const i = left.indexOf(r);
    if (i >= 0) {
      left.splice(i, 1);
      found.push(r);
    } else missed.push(r);
  }
  return part(found, missed, left);
}

export function scoreJoins(reference: ScoredJoins, proposal: ScoredJoins, alternatives: Alternatives = {}): JoinsScore {
  const thing = (r: { domain: string; type: string }) => `${r.domain}: ${r.type}`;
  const pair = (a: string, b: string) => [a, b].sort((x, y) => normal(x).localeCompare(normal(y))).join(' and ');
  const same = matchAll(
    (reference.same ?? []).map((s) => pair(thing(s.first), thing(s.second))),
    (proposal.same ?? []).map((s) => pair(thing(s.first), thing(s.second))),
  );
  // Relationships, by the two types they join; named by the reference's own words where found.
  const relKey = (r: { from: string; to: string }) => pair(normal(r.from), normal(r.to));
  const relName = (r: { label: string; from: string; to: string }) => `${r.from} ${r.label} ${r.to}`;
  const refRels = reference.relationships ?? [];
  const propRels = [...(proposal.relationships ?? [])];
  const relFound: string[] = [];
  const relMissed: string[] = [];
  for (const rr of refRels) {
    const i = propRels.findIndex((pr) => relKey(pr) === relKey(rr));
    if (i >= 0) {
      propRels.splice(i, 1);
      relFound.push(relName(rr));
    } else relMissed.push(relName(rr));
  }
  const relationships = part(relFound, relMissed, propRels.map(relName));
  // Methods, on the same type, by label or alternative.
  const propMethods = [...(proposal.methods ?? [])];
  const mFound: string[] = [];
  const mMissed: string[] = [];
  for (const rm of reference.methods ?? []) {
    const key = `${rm.on}: ${rm.label}`;
    const names = new Set([rm.label, ...(alternatives.methods?.[key] ?? [])].map(normal));
    const i = propMethods.findIndex((pm) => normal(pm.on) === normal(rm.on) && names.has(normal(pm.label)));
    if (i >= 0) {
      propMethods.splice(i, 1);
      mFound.push(key);
    } else mMissed.push(key);
  }
  const methods = part(mFound, mMissed, propMethods.map((m) => `${m.on}: ${m.label}`));
  // Roles across domains: each type a role reaches through the joins, widened or described there.
  const reach = (j: ScoredJoins) => [
    ...(j.widens ?? []).flatMap((w) => (w.reaches ?? []).map((t) => `${w.role} reaches ${t}`)),
    ...(j.roles ?? []).flatMap((r) => (r.reaches ?? []).map((t) => `${r.label} reaches ${t}`)),
  ];
  const norm = (items: string[]) => items.map(normal);
  const refReach = reach(reference);
  const propReach = reach(proposal);
  const scored = matchAll(norm(refReach), norm(propReach));
  const named = (items: string[], from: string[]) => items.map((n) => from.find((f) => normal(f) === n) ?? n);
  const roles = { ...scored, found: named(scored.found, refReach), missed: named(scored.missed, refReach), invented: named(scored.invented, propReach) };
  return { same, relationships, methods, roles };
}

/** Scores a run whose conversation ended with no joins proposed. */
export function scoreNoJoins(reference: ScoredJoins): JoinsScore {
  return scoreJoins(reference, {});
}
