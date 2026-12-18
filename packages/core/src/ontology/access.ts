import type * as oxigraph from 'oxigraph';
import { select } from './ontology';
import { titlePrefixes, templateProperties } from './titles';
import { difference, rolePermissions, variantKey, variantPermissions, type Permissions } from './holdings';

// Access, in layers (platform spec 3.3, Roles and permissions). A role reaches the object types it lists, and those its
// shorthands give it; nothing else exists for it. Actions and property visibility apply only within what it reaches.
// The shorthands are read against the ontology as it stands, so a type a change set adds in a domain is reached at once
// by the roles that reach that domain, exactly as if the shorthand had been expanded again.

/**
 * The shorthands' common filter: not left out by name, and never a type that holds personal data, which a role reaches
 * only by naming it, for work that needs it (platform spec 3.3, the minimum necessary).
 */
const shorthandFilter = (role: string) => `
  FILTER NOT EXISTS { <${role}> p:mayNotAccess ?t }
  FILTER NOT EXISTS { ?t p:holdsPersonalData true }`;

/** The object types a role reaches: those it lists, and those its shorthands give it. */
export function accessibleTypes(store: oxigraph.Store, role: string): Set<string> {
  const rows = select(
    store,
    // Each branch binds ?t itself: a filter in a branch sees only that branch's bindings.
    `SELECT DISTINCT ?t WHERE {
      { <${role}> p:mayAccess ?t . ?t a p:ObjectType }
      UNION { <${role}> p:mayAccessAllTypes true . ?t a p:ObjectType ${shorthandFilter(role)} }
      UNION { <${role}> p:mayAccessDomain ?d . ?t a p:ObjectType ; p:inDomain ?d ${shorthandFilter(role)} }
    }`,
  );
  return new Set(rows.map((r) => r.t));
}

/** The properties a role does not see on the objects it reaches: sensitive ones it is not granted, and any withheld from it. */
export function unseenProperties(store: oxigraph.Store, role: string): Set<string> {
  const rows = select(
    store,
    `SELECT DISTINCT ?x WHERE {
      { ?x p:sensitive true FILTER NOT EXISTS { <${role}> p:maySee ?x } }
      UNION { <${role}> p:mayNotSee ?x }
    }`,
  );
  return new Set(rows.map((r) => r.x));
}

/** The types whose objects a property describes: through each type's node shape, as a template or the platform writes it. */
const typesOfProperty = (property: string) => `{ ?shape sh:targetClass ?type } UNION { ?shape p:describes ?type }
  ?shape sh:property/sh:path <${property}> .`;

/**
 * Grants that depend on one the role lacks (platform spec 3.3, Grants stay consistent), as sentences naming the role and
 * the grant. The ontology is in error while there are any.
 */
export function accessErrors(store: oxigraph.Store): string[] {
  const errors: string[] = [];
  const name = (iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
  for (const { role } of select(store, `SELECT ?role WHERE { ?role a p:Role }`)) {
    const reached = accessibleTypes(store, role);
    const who = name(role);
    if (select(store, `SELECT ?x WHERE { <${role}> p:forAgents true . { <${role}> p:mayAccessAllTypes true } UNION { <${role}> p:mayAccessDomain ?x } } LIMIT 1`).length) {
      errors.push(`${who} is a role for agents, so it lists each type it reaches, never by a shorthand`);
    }
    for (const { t } of select(store, `SELECT ?t WHERE { <${role}> p:readsNoPersonalData true ; p:mayAccess ?t . ?t p:holdsPersonalData true }`)) {
      errors.push(`${who} reads no personal data, but lists ${name(t)}, which holds it`);
    }
    for (const { t } of select(store, `SELECT ?t WHERE { <${role}> p:mayAccess ?t ; p:mayNotAccess ?t }`)) {
      errors.push(`${who} both lists ${name(t)} and leaves it out`);
    }
    errors.push(...permissionErrors(store, who, { ...rolePermissions(store, role), access: reached }));
  }
  errors.push(...variantErrors(store));
  // A title is shown wherever its object is, so it may use only what no role hides (platform spec 3.1, Title).
  for (const { type, t } of select(store, `SELECT ?type ?t WHERE { ?type a p:ObjectType ; p:titleTemplate ?t }`)) {
    for (const x of templateProperties(t, titlePrefixes(store))) {
      if (select(store, `SELECT ?s WHERE { <${x}> p:sensitive true } LIMIT 1`).length) errors.push(`${name(type)} is titled by ${name(x)}, which is sensitive`);
    }
  }
  return errors;
}

const label = (store: oxigraph.Store, iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;

/** Grants that depend on one the same role or variant lacks: actions and visibility only within what it reaches. */
export function permissionErrors(store: oxigraph.Store, who: string, permissions: Permissions): string[] {
  const errors: string[] = [];
  const name = (iri: string) => label(store, iri);
  // A method on several types may be run on those the role reaches; it must reach at least one.
  for (const m of permissions.run) {
    const types = select(store, `SELECT ?t WHERE { <${m}> p:appliesTo ?t }`).map((r) => r.t);
    if (types.length && !types.some((t) => permissions.access.has(t))) errors.push(`${who} may run ${name(m)}, but reaches no type it applies to`);
  }
  for (const [verb, granted] of [['create', permissions.create], ['edit', permissions.edit]] as const) {
    for (const t of granted) if (!permissions.access.has(t)) errors.push(`${who} may ${verb} ${name(t)}, but does not reach it`);
  }
  for (const x of permissions.see) {
    if (!select(store, `SELECT ?s WHERE { <${x}> p:sensitive true } LIMIT 1`).length) {
      errors.push(`${who} is granted ${name(x)}, which is not sensitive, so every role that reaches it sees it`);
    }
    const types = select(store, `SELECT DISTINCT ?type WHERE { ${typesOfProperty(x)} }`).map((r) => r.type);
    if (!types.some((t) => permissions.access.has(t))) errors.push(`${who} is granted ${name(x)}, but reaches no type that has it`);
  }
  return errors;
}

/**
 * Variants (platform spec 3.3): a difference from a canonical role, which is the variant's identity. So a difference must
 * change something, add only what the role lacks and remove only what it grants, be written without shorthands, and
 * belong to one variant of the role; and what it leaves the holder must be consistent, as a role's grants must.
 */
function variantErrors(store: oxigraph.Store): string[] {
  const errors: string[] = [];
  const byKey = new Map<string, string>();
  // A variant that merged into its role is held by nobody and kept only so the record reads (platform spec 3.3, Learning
  // from variants); its difference was written against the role's earlier defaults.
  for (const { v } of select(store, `SELECT ?v WHERE { ?v a p:Variant FILTER NOT EXISTS { ?v p:mergedInto ?r } } ORDER BY ?v`)) {
    const own = variantProblems(store, v);
    errors.push(...own);
    if (own.length) continue;
    const key = variantKey(store, v);
    const same = byKey.get(key);
    if (same) errors.push(`${label(store, same)} and ${label(store, v)} are the same variant of ${label(store, difference(store, v).role!)}: a variant is identified by its difference`);
    else byKey.set(key, v);
  }
  return errors;
}

/**
 * What is wrong with one variant on its own: a difference that changes nothing, adds what the role grants or removes what
 * it does not, uses a shorthand, adds personal data to a role that reads none, or leaves grants that are inconsistent.
 */
export function variantProblems(store: oxigraph.Store, v: string): string[] {
  const errors: string[] = [];
  const name = (iri: string) => label(store, iri);
  const who = name(v);
  const { role, adds, removes } = difference(store, v);
  if (!role || !select(store, `SELECT ?r WHERE { <${role}> a p:Role } LIMIT 1`).length) return [`${who} is a variant of no role`];
  const base = rolePermissions(store, role);
  const layers: [keyof Permissions, string][] = [['access', 'access'], ['run', 'run'], ['create', 'create'], ['edit', 'edit'], ['see', 'see'], ['notSee', 'not see']];
  let changes = 0;
  for (const [layer, verb] of layers) {
    for (const x of adds[layer]) {
      changes++;
      if (base[layer].has(x)) errors.push(`${who} adds what ${name(role)} already grants: may ${verb} ${name(x)}`);
    }
    for (const x of removes[layer]) {
      changes++;
      if (!base[layer].has(x)) errors.push(`${who} removes what ${name(role)} does not grant: may ${verb} ${name(x)}`);
    }
  }
  if (select(store, `SELECT ?n WHERE { <${v}> p:adds|p:removes ?n . { ?n p:mayAccessAllTypes ?x } UNION { ?n p:mayAccessDomain ?x } UNION { ?n p:mayNotAccess ?x } } LIMIT 1`).length) {
    errors.push(`${who} writes its difference with a shorthand; a variant names each type it adds or removes`);
  }
  for (const t of adds.access) {
    if (select(store, `SELECT ?x WHERE { <${role}> p:readsNoPersonalData true . <${t}> p:holdsPersonalData true } LIMIT 1`).length) {
      errors.push(`${who} adds ${name(t)}, which holds personal data, to ${name(role)}, which reads none`);
    }
  }
  if (!changes) return [...errors, `${who} changes nothing in ${name(role)}, so it is the role itself`];
  return [...errors, ...permissionErrors(store, who, variantPermissions(store, v))];
}

/** Refuses an ontology whose grants are inconsistent, naming every error. */
export function checkAccess(store: oxigraph.Store): void {
  const errors = accessErrors(store);
  if (errors.length) throw new Error(`The ontology's access is inconsistent (platform spec 3.3):\n- ${errors.join('\n- ')}`);
}
