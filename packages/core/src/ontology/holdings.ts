import type * as oxigraph from 'oxigraph';
import { ask, select } from './ontology';
import { accessibleTypes, permissionErrors } from './access';

// Holdings and effective permissions (platform spec 3.3, Variants; Many hats). A person holds any number of roles, each
// as the role itself or as one of its variants. A variant's permissions are its role's, plus what it adds, minus what it
// removes. A person acts with every holding at once, and each permission keeps its holding's limits: a scoped holding's
// permissions apply only within the person's assignments, so a second role never widens the first one's scope.

/** One layer each (platform spec 3.3, Permissions are the unit): access, actions, and visibility. */
export interface Permissions {
  /** Object types reached. */
  access: Set<string>;
  run: Set<string>;
  create: Set<string>;
  edit: Set<string>;
  /** Sensitive properties granted. */
  see: Set<string>;
  /** Properties withheld that would otherwise be seen. */
  notSee: Set<string>;
}

export interface Holding {
  /** The role or variant held: what the audit records as the capacity a person acted in. */
  iri: string;
  /** The canonical role, the holding itself or the role its variant differs from. */
  role: string;
  variant?: string;
  /** Its permissions apply only within the principal's assignments. */
  scoped: boolean;
  permissions: Permissions;
  /** Properties not seen on the types reached: sensitive ones not granted, and those withheld. */
  unseen: Set<string>;
}

const GRANTS = { access: 'mayAccess', run: 'mayRun', create: 'mayCreate', edit: 'mayEdit', see: 'maySee', notSee: 'mayNotSee' } as const;
type Layer = keyof typeof GRANTS;

const objects = (store: oxigraph.Store, subject: string, predicate: string) =>
  new Set(select(store, `SELECT ?o WHERE { <${subject}> p:${predicate} ?o }`).map((r) => r.o));

const empty = (): Permissions => ({ access: new Set(), run: new Set(), create: new Set(), edit: new Set(), see: new Set(), notSee: new Set() });

/** What a difference node grants, layer by layer, as written. */
function written(store: oxigraph.Store, node: string): Permissions {
  return Object.fromEntries((Object.keys(GRANTS) as Layer[]).map((layer) => [layer, objects(store, node, GRANTS[layer])])) as unknown as Permissions;
}

/** A canonical role's permissions, its shorthands read against the ontology as it stands. */
export function rolePermissions(store: oxigraph.Store, role: string): Permissions {
  return { ...written(store, role), access: accessibleTypes(store, role) };
}

export const isVariant = (store: oxigraph.Store, iri: string) => ask(store, `ASK { <${iri}> a p:Variant }`);

/** The difference a variant makes to its role, as added and removed permissions. */
export function difference(store: oxigraph.Store, variant: string): { role?: string; adds: Permissions; removes: Permissions } {
  const role = select(store, `SELECT ?r WHERE { <${variant}> p:variantOf ?r }`)[0]?.r;
  const union = (predicate: string): Permissions => {
    const nodes = [...objects(store, variant, predicate)];
    const merged = empty();
    for (const node of nodes) for (const [layer, values] of Object.entries(written(store, node)) as [Layer, Set<string>][]) for (const v of values) merged[layer].add(v);
    return merged;
  };
  return { role, adds: union('adds'), removes: union('removes') };
}

/** A variant's permissions: its role's, plus what it adds, minus what it removes. */
export function variantPermissions(store: oxigraph.Store, variant: string): Permissions {
  const { role, adds, removes } = difference(store, variant);
  const base = role ? rolePermissions(store, role) : empty();
  const result = empty();
  for (const layer of Object.keys(GRANTS) as Layer[]) {
    for (const x of base[layer]) if (!removes[layer].has(x)) result[layer].add(x);
    for (const x of adds[layer]) result[layer].add(x);
  }
  return result;
}

/** A role and a difference as one comparable key that holds no data (platform spec 3.3, Variants). */
export function differenceKey(role: string, adds: Permissions, removes: Permissions): string {
  const part = (sign: string, p: Permissions) =>
    (Object.keys(GRANTS) as Layer[]).flatMap((layer) => [...p[layer]].sort().map((x) => `${sign}${GRANTS[layer]} ${x}`));
  return [role, ...part('+', adds), ...part('-', removes)].join('\n');
}

/** The variant's identity: its role and its difference, as one comparable key that holds no data (platform spec 3.3). */
export function variantKey(store: oxigraph.Store, variant: string): string {
  const { role, adds, removes } = difference(store, variant);
  return differenceKey(role ?? '', adds, removes);
}

const unseenFor = (store: oxigraph.Store, permissions: Permissions) =>
  new Set([
    ...select(store, `SELECT ?x WHERE { ?x p:sensitive true }`).map((r) => r.x).filter((x) => !permissions.see.has(x)),
    ...permissions.notSee,
  ]);

/** One holding, a role or a variant, with its permissions and limits. */
export function holding(store: oxigraph.Store, iri: string): Holding {
  const variant = isVariant(store, iri) ? iri : undefined;
  const role = variant ? (difference(store, variant).role ?? iri) : iri;
  const permissions = variant ? variantPermissions(store, variant) : rolePermissions(store, role);
  const scoped = ask(store, `ASK { { <${role}> p:scoped true } UNION { <${role}> p:forAgents true } }`);
  return { iri, role, variant, scoped, permissions, unseen: unseenFor(store, permissions) };
}

/** Today, as the date holdings and assignments are read against. */
export const todayOf = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * The roles and variants a principal holds on a day (platform spec 3.3, Who changes access). A person holds those of
 * their holdings that are granted and in force that day, from the first day to the last; one waiting for approval,
 * declined, not yet begun or ended grants nothing. An agent holds its one role, part of its registration (spec 3.4).
 */
export function heldOn(store: oxigraph.Store, principal: string, today = todayOf()): string[] {
  const agent = select(store, `SELECT DISTINCT ?h WHERE { <${principal}> a p:Agent ; p:actsAs ?h . ?h a p:Role }`).map((r) => r.h);
  if (agent.length) return agent;
  return select(store, `SELECT DISTINCT ?h WHERE { ?g a p:Holding ; p:holder <${principal}> ; p:holds ?h ; p:holdingStatus p:HoldingStatus-granted ; p:heldFrom ?from .
      FILTER(?from <= "${today}"^^xsd:date) OPTIONAL { ?g p:heldUntil ?until } FILTER(!BOUND(?until) || ?until >= "${today}"^^xsd:date)
      { ?h a p:Role } UNION { ?h a p:Variant } }`).map((r) => r.h);
}

/** Everything a principal holds on a day, ordered by the name of each holding's role, then the holding. */
export function holdingsOf(store: oxigraph.Store, principal: string, today = todayOf()): Holding[] {
  const held = heldOn(store, principal, today).map((h) => holding(store, h));
  const name = (iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
  return held.sort((a, b) => name(a.role).localeCompare(name(b.role)) || a.iri.localeCompare(b.iri));
}

/**
 * What a grant of a role or variant would add to a person's access to personal data (platform spec 3.3, Personal data
 * takes a second person): the types holding personal data it reaches, and the sensitive properties it sees, that none
 * of the person's holdings in force today already does. Empty when the grant widens nothing, so it needs no approval.
 */
export function personalDataWidened(store: oxigraph.Store, person: string, held: string, today = todayOf()): string[] {
  const granted = holding(store, held).permissions;
  const current = holdingsOf(store, person, today).map((h) => h.permissions);
  const personal = new Set(select(store, `SELECT ?t WHERE { ?t p:holdsPersonalData true }`).map((r) => r.t));
  const sensitive = new Set(select(store, `SELECT ?x WHERE { ?x p:sensitive true }`).map((r) => r.x));
  return [
    ...[...granted.access].filter((t) => personal.has(t) && !current.some((c) => c.access.has(t))),
    ...[...granted.see].filter((x) => sensitive.has(x) && !current.some((c) => c.see.has(x))),
  ].sort();
}

/**
 * A principal's effective permissions: the union of its holdings, each within its limits. An object either lies within
 * the principal's scope, where every holding applies, or outside it, where only unscoped holdings do; an object of a
 * type not limited by scope lies within it for everyone.
 */
export class Effective {
  /** Every object type in the ontology, so those no holding reaches can be named as not existing. */
  private readonly allTypes: string[];

  constructor(
    store: oxigraph.Store,
    readonly holdings: Holding[],
  ) {
    this.allTypes = select(store, `SELECT ?t WHERE { ?t a p:ObjectType }`).map((r) => r.t);
  }

  static of(store: oxigraph.Store, principal: string, today = todayOf()): Effective {
    return new Effective(store, holdingsOf(store, principal, today));
  }

  /** The holdings that apply to an object within or outside the principal's scope. */
  applicable(inScope = true): Holding[] {
    return inScope ? this.holdings : this.holdings.filter((h) => !h.scoped);
  }

  /** The holdings that reach a type, for an object within or outside scope. */
  reaching(type: string, inScope = true): Holding[] {
    return this.applicable(inScope).filter((h) => h.permissions.access.has(type));
  }

  reaches(type: string, inScope = true): boolean {
    return this.reaching(type, inScope).length > 0;
  }

  /** Every type some holding reaches. */
  types(): Set<string> {
    return new Set(this.holdings.flatMap((h) => [...h.permissions.access]));
  }

  /** Whether only scoped holdings reach the type, so its objects outside the principal's scope do not exist for it. */
  scopedOnly(type: string): boolean {
    return this.reaches(type) && !this.reaches(type, false);
  }

  /** The holdings whose permission to run a method on an object of this type applies: the capacities it is run in. */
  running(method: string, type: string, inScope = true): Holding[] {
    return this.reaching(type, inScope).filter((h) => h.permissions.run.has(method));
  }

  /** The holdings that may run a method on any type they reach, for what is offered before an object is chosen. */
  mayRunAnywhere(method: string): Holding[] {
    return this.holdings.filter((h) => h.permissions.run.has(method));
  }

  creating(type: string): Holding[] {
    return this.reaching(type).filter((h) => h.permissions.create.has(type));
  }

  editing(type: string, inScope = true): Holding[] {
    return this.reaching(type, inScope).filter((h) => h.permissions.edit.has(type));
  }

  /**
   * What does not exist for the principal on objects of a type within or outside its scope: the types no applicable
   * holding reaches, and the properties none of the holdings reaching the type sees. Without a type, the properties no
   * holding that reaches anything sees, for answers over many types at once.
   */
  hidden(inScope = true, type?: string): Set<string> {
    const applicable = this.applicable(inScope);
    const reached = new Set(applicable.flatMap((h) => [...h.permissions.access]));
    const result = new Set(this.allTypes.filter((t) => !reached.has(t)));
    const seeing = type ? applicable.filter((h) => h.permissions.access.has(type)) : applicable;
    const unseen = seeing.map((h) => h.unseen);
    // A property is hidden when every holding that applies leaves it unseen.
    for (const property of new Set(unseen.flatMap((u) => [...u]))) if (unseen.every((u) => u.has(property))) result.add(property);
    return result;
  }

  /** The canonical roles held, in order, once each. */
  roles(): string[] {
    return [...new Set(this.holdings.map((h) => h.role))];
  }
}

// Changing what a holding grants (platform spec 3.3, Who changes access). A permission is a grant and its term, such as
// running a method; as an input it is one token, the grant's name and the term, such as "mayRun@<method>".

/** One permission the Access Steward may check or uncheck, with the object type it is listed under. */
export interface PermissionChoice {
  value: string;
  label: string;
  /** The object type it is listed under, by name. */
  group: string;
}

const CHANGEABLE: Layer[] = ['access', 'create', 'edit', 'run', 'see'];
const token = (layer: Layer, term: string) => `${GRANTS[layer]}@${term}`;
const LAYER_OF = new Map<string, Layer>((Object.keys(GRANTS) as Layer[]).map((layer) => [GRANTS[layer], layer]));

/** The tokens of a set of permissions, in the layers a change offers. */
export function permissionTokens(permissions: Permissions): Set<string> {
  return new Set(CHANGEABLE.flatMap((layer) => [...permissions[layer]].map((term) => token(layer, term))));
}

/** A token's layer and term, or undefined when it names no grant a change offers. */
export function parsePermission(value: string): { layer: Layer; term: string } | undefined {
  const at = value.indexOf('@');
  const layer = LAYER_OF.get(value.slice(0, at));
  return at > 0 && layer && CHANGEABLE.includes(layer) ? { layer, term: value.slice(at + 1) } : undefined;
}

/**
 * What a change to a holding of this role or variant offers, as checkboxes grouped by object type (platform spec 3.3,
 * Changing what a holding grants): the types of the role's work domains and those it reaches now, the ones it reaches
 * first; and for each, reaching it, creating and editing it, running each of its methods and seeing each sensitive
 * property. A role that reads no personal data is offered no type that holds it. A method on several types is listed
 * once, under the first of them.
 */
export function permissionChoices(store: oxigraph.Store, held: string): PermissionChoice[] {
  const { role, permissions } = holding(store, held);
  const name = (iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
  const ofDomains = select(store, `SELECT DISTINCT ?t WHERE { <${role}> p:worksIn ?d . ?t a p:ObjectType ; p:inDomain ?d }`).map((r) => r.t);
  const noPersonal = ask(store, `ASK { <${role}> p:readsNoPersonalData true }`);
  const personal = new Set(select(store, `SELECT ?t WHERE { ?t p:holdsPersonalData true }`).map((r) => r.t));
  const types = [...new Set([...permissions.access, ...ofDomains])]
    .filter((t) => ask(store, `ASK { <${t}> a p:ObjectType }`) && !(noPersonal && personal.has(t)))
    .sort((a, b) => Number(permissions.access.has(b)) - Number(permissions.access.has(a)) || name(a).localeCompare(name(b)));
  return choicesOver(store, types);
}

/**
 * The permissions offered over these object types, in this order, as checkboxes grouped by type: reaching it, creating
 * and editing it unless it changes only through methods, running each of its methods and seeing each sensitive property.
 * A method on several types is listed once, under the first of them.
 */
function choicesOver(store: oxigraph.Store, types: string[]): PermissionChoice[] {
  const name = (iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
  const choices: PermissionChoice[] = [];
  const listed = new Set<string>();
  for (const t of types) {
    const group = name(t);
    const add = (layer: Layer, term: string, label: string) => {
      const value = token(layer, term);
      if (listed.has(value)) return;
      listed.add(value);
      choices.push({ value, label, group });
    };
    add('access', t, `Reach ${group.toLowerCase()}`);
    if (!ask(store, `ASK { <${t}> p:onlyThroughMethods true }`)) {
      add('create', t, `Create ${group.toLowerCase()}`);
      add('edit', t, `Edit ${group.toLowerCase()}`);
    }
    for (const { m, l } of select(store, `SELECT ?m ?l WHERE { ?m a p:Method ; p:appliesTo <${t}> ; rdfs:label ?l } ORDER BY ?l`)) add('run', m, l);
    for (const { x, l } of select(store, `SELECT DISTINCT ?x ?l WHERE { { ?shape sh:targetClass <${t}> } UNION { ?shape p:describes <${t}> }
        ?shape sh:property/sh:path ?x . ?x p:sensitive true ; rdfs:label ?l } ORDER BY ?l`)) add('see', x, `See ${l}`);
  }
  return choices;
}

/**
 * The permissions a holding of a role or variant would grant with these offered permissions checked: what it grants now,
 * with every offered permission set as checked, and those not offered, such as properties withheld, kept as they are.
 */
export function changedPermissions(store: oxigraph.Store, held: string, checked: string[]): Permissions {
  const current = holding(store, held).permissions;
  const offered = new Set(permissionChoices(store, held).map((c) => c.value));
  const result = empty();
  for (const layer of Object.keys(GRANTS) as Layer[]) for (const term of current[layer]) if (!offered.has(token(layer, term))) result[layer].add(term);
  for (const value of checked) {
    const parsed = parsePermission(value);
    if (parsed && offered.has(value)) result[parsed.layer].add(parsed.term);
  }
  return result;
}

/** A role's difference to reach these permissions: what is added to the role's own, and what is removed from them. */
export function differenceTo(store: oxigraph.Store, role: string, permissions: Permissions): { adds: Permissions; removes: Permissions } {
  const base = rolePermissions(store, role);
  const adds = empty();
  const removes = empty();
  for (const layer of Object.keys(GRANTS) as Layer[]) {
    for (const x of permissions[layer]) if (!base[layer].has(x)) adds[layer].add(x);
    for (const x of base[layer]) if (!permissions[layer].has(x)) removes[layer].add(x);
  }
  return { adds, removes };
}

export const isEmpty = (p: Permissions) => (Object.keys(GRANTS) as Layer[]).every((layer) => !p[layer].size);

/** The variant of a role with exactly this difference, if one exists: a variant is identified by its difference. */
export function variantWith(store: oxigraph.Store, role: string, adds: Permissions, removes: Permissions): string | undefined {
  const key = differenceKey(role, adds, removes);
  return select(store, `SELECT ?v WHERE { ?v a p:Variant ; p:variantOf <${role}> FILTER NOT EXISTS { ?v p:mergedInto ?m } } ORDER BY ?v`).map((r) => r.v).find((v) => variantKey(store, v) === key);
}

/** The grants a difference node is written with, per layer, as predicate and term: how a new variant is written. */
export function grantStatements(p: Permissions): { predicate: string; term: string }[] {
  return (Object.keys(GRANTS) as Layer[]).flatMap((layer) => [...p[layer]].sort().map((term) => ({ predicate: GRANTS[layer], term })));
}

/**
 * A variant's label from its difference (platform spec 3.3, Variants: otherwise labelled by its difference), such as
 * "Clinical Data Manager without Lock study" or "Clinical Research Associate who also sees note from the reporter".
 */
export function differenceLabel(store: oxigraph.Store, role: string, adds: Permissions, removes: Permissions): string {
  const name = (iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
  const phrase = (layer: Layer, term: string, also: boolean) => {
    const n = layer === 'run' ? name(term) : name(term).toLowerCase();
    if (layer === 'run') return also ? `runs ${n}` : n;
    const verb = { access: ['reaches', 'reaching'], create: ['creates', 'creating'], edit: ['edits', 'editing'], see: ['sees', 'seeing'], notSee: ['does not see', 'hiding'] }[layer];
    return `${also ? verb[0] : verb[1]} ${n}`;
  };
  const list = (items: string[]) => {
    const shown = items.length > 3 ? [...items.slice(0, 2), `${items.length - 2} more`] : items;
    return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0];
  };
  const terms = (p: Permissions, also: boolean) => (Object.keys(GRANTS) as Layer[]).flatMap((layer) => [...p[layer]].sort().map((t) => phrase(layer, t, also)));
  const removed = terms(removes, false);
  const added = terms(adds, true);
  return [name(role), removed.length ? `without ${list(removed)}` : '', added.length ? `${removed.length ? 'and ' : ''}who also ${list(added)}` : '']
    .filter(Boolean)
    .join(' ');
}

// Learning from variants (platform spec 3.3): the platform's rules, with the numbers the template sets.

/** A template's numbers for the rules on variants; a rule with no number raises nothing. */
export interface VariantRules {
  commonAtLeast?: number;
  commonShare?: number;
  growingOverDays?: number;
  reviewHeldByOne: boolean;
}

/** The template's numbers, or undefined when it sets none, so no suggestion is raised. */
export function variantRules(store: oxigraph.Store): VariantRules | undefined {
  const r = select(store, `SELECT ?atLeast ?share ?days ?review WHERE { ?r a p:VariantRules OPTIONAL { ?r p:commonAtLeast ?atLeast } OPTIONAL { ?r p:commonShare ?share }
      OPTIONAL { ?r p:growingOverDays ?days } OPTIONAL { ?r p:reviewHeldByOne ?review } } LIMIT 1`)[0];
  if (!r) return undefined;
  const n = (x?: string) => (x === undefined ? undefined : Number(x));
  return { commonAtLeast: n(r.atLeast), commonShare: n(r.share), growingOverDays: n(r.days), reviewHeldByOne: r.review === 'true' };
}

/** A date some days earlier, as an ISO date. */
export function daysBefore(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** The people with a granted holding of a role or variant in force on a day. */
export function holdersOn(store: oxigraph.Store, held: string, day: string): Set<string> {
  return new Set(
    select(store, `SELECT DISTINCT ?who WHERE { ?g a p:Holding ; p:holder ?who ; p:holds <${held}> ; p:holdingStatus p:HoldingStatus-granted ; p:heldFrom ?from .
        FILTER(?from <= "${day}"^^xsd:date) OPTIONAL { ?g p:heldUntil ?until } FILTER(!BOUND(?until) || ?until >= "${day}"^^xsd:date) }`).map((r) => r.who),
  );
}

export type SuggestionKind = 'common' | 'growing' | 'heldByOne';

/** How many hold a variant and its role today, and on the window's first day, with the first rule it meets. */
export interface VariantCount {
  variant: string;
  role: string;
  holders: number;
  roleHolders: number;
  /** Holders on the first day of the window, when the template sets one. */
  before?: number;
  kind?: SuggestionKind;
}

/**
 * Each variant in use of a role, counted against the rules (platform spec 3.3, Learning from variants): a holder is a
 * person with a holding in force today, counted once. Common first, then growing, then held by one. Variants that merged
 * into their role are left out.
 */
export function variantCounts(store: oxigraph.Store, role: string, today: string, rules: VariantRules): VariantCount[] {
  const variants = select(store, `SELECT ?v WHERE { ?v a p:Variant ; p:variantOf <${role}> FILTER NOT EXISTS { ?v p:mergedInto ?m } } ORDER BY ?v`).map((r) => r.v);
  const everyone = new Set(holdersOn(store, role, today));
  const byVariant = new Map(variants.map((v) => [v, holdersOn(store, v, today)]));
  for (const people of byVariant.values()) for (const who of people) everyone.add(who);
  const start = rules.growingOverDays !== undefined ? daysBefore(today, rules.growingOverDays) : undefined;
  return variants.map((variant) => {
    const holders = byVariant.get(variant)!.size;
    const before = start !== undefined ? holdersOn(store, variant, start).size : undefined;
    let kind: SuggestionKind | undefined;
    const common = rules.commonAtLeast !== undefined || rules.commonShare !== undefined;
    if (common && holders > 0 && holders >= (rules.commonAtLeast ?? 1) && holders >= (rules.commonShare ?? 0) * everyone.size) kind = 'common';
    else if (before !== undefined && holders > before && holders > 1) kind = 'growing';
    else if (rules.reviewHeldByOne && holders === 1) kind = 'heldByOne';
    return { variant, role, holders, roleHolders: everyone.size, before, kind };
  });
}

// From permissions to roles (platform spec 3.3, Both directions): given what a person needs, the holdings that grant
// exactly that, each a canonical role or the variant of it with the difference, the difference as small as it can be.

/** What a role match offers: every permission over every object type, the types by name. */
export function matchChoices(store: oxigraph.Store): PermissionChoice[] {
  const types = select(store, `SELECT ?t ?l WHERE { ?t a p:ObjectType ; rdfs:label ?l }`)
    .sort((a, b) => a.l.localeCompare(b.l) || a.t.localeCompare(b.t))
    .map((r) => r.t);
  return choicesOver(store, types);
}

/** Where a role match starts: reaching every object type that holds no personal data, as a role's shorthand does. */
export function startingPermissions(store: oxigraph.Store): Permissions {
  const result = empty();
  for (const { t } of select(store, `SELECT ?t WHERE { ?t a p:ObjectType FILTER NOT EXISTS { ?t p:holdsPersonalData true } }`)) result.access.add(t);
  return result;
}

/** Permissions from tokens such as "mayRun@<method>"; tokens that name no grant a change offers are left out. */
export function permissionsFrom(tokens: Iterable<string>): Permissions {
  const result = empty();
  for (const value of tokens) {
    const parsed = parsePermission(value);
    if (parsed) result[parsed.layer].add(parsed.term);
  }
  return result;
}

/** One holding a role match proposes: a canonical role, and the permissions it would grant, with its difference. */
export interface MatchProposal {
  role: string;
  permissions: Permissions;
  adds: Permissions;
  removes: Permissions;
  /** The difference, each permission that touches personal data counted twice. */
  difference: number;
}

export interface RoleMatchPlan {
  /** The holdings proposed, the closest role first. */
  proposals: MatchProposal[];
  /** Their differences together. */
  difference: number;
  /** The one role closest on its own, and its difference. */
  closest: { role: string; difference: number };
}

/**
 * The holdings that together grant exactly the permissions given, with the smallest difference (platform spec 3.3, Both
 * directions). Each permission a holding adds or removes counts once, or twice when it touches personal data: reaching,
 * creating or editing a type that holds it, running a method on one, or seeing a sensitive property. The match starts
 * from the closest role on its own, preferring the role whose work domains hold more of what is given, then by name, and
 * adds another role only while that makes the whole difference smaller. Each role keeps what it grants of what is given;
 * what none grants goes to the holding that reaches its type, or else to the one whose work domains hold it, or else to
 * the first, never adding personal data to a role that reads none. What a role withholds is kept. Undefined when no role
 * for people can be matched at all.
 */
export function matchRoles(store: oxigraph.Store, given: Permissions): RoleMatchPlan | undefined {
  const name = (iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
  const personal = new Set(select(store, `SELECT ?t WHERE { ?t p:holdsPersonalData true }`).map((r) => r.t));
  const sensitive = new Set(select(store, `SELECT ?x WHERE { ?x p:sensitive true }`).map((r) => r.x));
  const typesCache = new Map<string, string[]>();
  const typesOf = (layer: Layer, term: string): string[] => {
    if (layer === 'access' || layer === 'create' || layer === 'edit') return [term];
    const key = token(layer, term);
    if (!typesCache.has(key)) {
      typesCache.set(key, layer === 'run'
        ? select(store, `SELECT ?t WHERE { <${term}> p:appliesTo ?t } ORDER BY ?t`).map((r) => r.t)
        : select(store, `SELECT DISTINCT ?t WHERE { { ?shape sh:targetClass ?t } UNION { ?shape p:describes ?t } ?shape sh:property/sh:path <${term}> } ORDER BY ?t`).map((r) => r.t));
    }
    return typesCache.get(key)!;
  };
  const touchesPersonal = (layer: Layer, term: string) =>
    layer === 'see' ? sensitive.has(term) : typesOf(layer, term).some((t) => personal.has(t));
  const weight = (layer: Layer, term: string) => (touchesPersonal(layer, term) ? 2 : 1);

  const roles = select(store, `SELECT ?r WHERE { ?r a p:Role FILTER NOT EXISTS { ?r p:forAgents true } }`).map((r) => r.r)
    .sort((a, b) => name(a).localeCompare(name(b)) || a.localeCompare(b));
  if (!roles.length) return undefined;
  const base = new Map(roles.map((r) => [r, rolePermissions(store, r)]));
  const noPersonal = new Set(roles.filter((r) => ask(store, `ASK { <${r}> p:readsNoPersonalData true }`)));
  const domainTypes = new Map(roles.map((r) => [r, new Set(select(store, `SELECT DISTINCT ?t WHERE { <${r}> p:worksIn ?d . ?t p:inDomain ?d }`).map((x) => x.t))]));
  const givenTokens = CHANGEABLE.flatMap((layer) => [...given[layer]].sort().map((term) => ({ layer, term })));
  // How well a role's work domains hold what is given: the tie-break between roles equally close.
  const fit = (role: string) => givenTokens.filter(({ layer, term }) => typesOf(layer, term).some((t) => domainTypes.get(role)!.has(t))).length;
  const fits = new Map(roles.map((r) => [r, fit(r)]));

  const planFor = (chosen: string[]): { proposals: MatchProposal[]; difference: number } | undefined => {
    const parts = chosen.map((role) => {
      const b = base.get(role)!;
      const permissions = empty();
      for (const layer of CHANGEABLE) for (const x of b[layer]) if (given[layer].has(x)) permissions[layer].add(x);
      for (const x of b.notSee) permissions.notSee.add(x);
      return { role, permissions };
    });
    for (const { layer, term } of givenTokens) {
      if (parts.some((pt) => pt.permissions[layer].has(term))) continue;
      const types = typesOf(layer, term);
      const allowed = touchesPersonal(layer, term) ? parts.filter((pt) => !noPersonal.has(pt.role)) : parts;
      const pick = allowed.find((pt) => types.some((t) => pt.permissions.access.has(t)))
        ?? allowed.find((pt) => types.some((t) => domainTypes.get(pt.role)!.has(t)))
        ?? allowed[0];
      if (!pick) return undefined;
      pick.permissions[layer].add(term);
    }
    let total = 0;
    const proposals = parts.map(({ role, permissions }) => {
      const { adds, removes } = differenceTo(store, role, permissions);
      let difference = 0;
      for (const layer of CHANGEABLE) for (const p of [adds, removes]) for (const x of p[layer]) difference += weight(layer, x);
      total += difference;
      return { role, permissions, adds, removes, difference };
    });
    return { proposals, difference: total };
  };

  const better = (a: { difference: number; role: string }, b: { difference: number; role: string }) =>
    a.difference - b.difference || fits.get(b.role)! - fits.get(a.role)! || name(a.role).localeCompare(name(b.role));
  const singles = roles
    .map((role) => ({ role, plan: planFor([role]) }))
    .filter((x): x is { role: string; plan: NonNullable<typeof x.plan> } => !!x.plan)
    .map((x) => ({ ...x, difference: x.plan.difference }))
    .sort(better);
  if (!singles.length) return undefined;
  const closest = { role: singles[0].role, difference: singles[0].difference };
  let chosen = [closest.role];
  let best = singles[0].plan;
  for (;;) {
    const next = roles
      .filter((r) => !chosen.includes(r))
      .map((role) => ({ role, plan: planFor([...chosen, role]) }))
      .filter((x): x is { role: string; plan: NonNullable<typeof x.plan> } => !!x.plan)
      .map((x) => ({ ...x, difference: x.plan.difference }))
      .sort(better)[0];
    if (!next || next.difference >= best.difference) break;
    chosen = [...chosen, next.role];
    best = next.plan;
  }
  for (const proposal of best.proposals) {
    const errors = permissionErrors(store, name(proposal.role), proposal.permissions);
    if (errors.length) return undefined;
  }
  return { ...best, closest };
}

/** The template's number for how close a role match must be to propose anything, if it sets one. */
export function matchWithin(store: oxigraph.Store): number | undefined {
  const value = select(store, `SELECT ?n WHERE { ?rules a p:VariantRules ; p:matchWithin ?n } LIMIT 1`)[0]?.n;
  return value === undefined ? undefined : Number(value);
}

/** What an outside grant means here (platform spec 3.3, Both directions): the permissions written on its meaning. */
export function meaningOf(store: oxigraph.Store, grant: string): Permissions {
  const node = select(store, `SELECT ?m WHERE { <${grant}> p:means ?m }`)[0]?.m;
  return node ? written(store, node) : empty();
}
