import type * as oxigraph from 'oxigraph';
import { ask, select } from './ontology';
import { accessibleTypes } from './access';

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

/** The variant's identity: its role and its difference, as one comparable key that holds no data (platform spec 3.3). */
export function variantKey(store: oxigraph.Store, variant: string): string {
  const { role, adds, removes } = difference(store, variant);
  const part = (sign: string, p: Permissions) =>
    (Object.keys(GRANTS) as Layer[]).flatMap((layer) => [...p[layer]].sort().map((x) => `${sign}${GRANTS[layer]} ${x}`));
  return [role ?? '', ...part('+', adds), ...part('-', removes)].join('\n');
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
