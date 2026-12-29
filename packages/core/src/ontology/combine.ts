import {
  compileWorld,
  DescriptionError,
  LIMITS,
  type CompiledWorld,
  type ExampleDescription,
  type MethodDescription,
  type PersonDescription,
  type RelationshipDescription,
  type RoleDescription,
  type TypeDescription,
  type WorldDescription,
  type PropertyReference,
} from './describe';

/**
 * Domains described apart, and joined (platform spec 3.1). A domain description covers one area on its own; a joined
 * world names the domain descriptions it uses and adds joins, which may name only their things. Combining applies the
 * joins' renames, merges the types declared the same where they agree, refuses where they conflict or where two parts
 * of different domains would make one term, naming both, and then compiles the whole as any description is compiled.
 * Nothing in a domain description is ever changed: combining works on a copy.
 */

/** A thing of one domain, by the domain's label and the thing's label. */
export interface DomainRef {
  domain: string;
  type: string;
}

/** Two types, of different domains, that are one thing in this world. The joined type takes the first's label. */
export interface SameThing {
  first: DomainRef;
  second: DomainRef;
  /** The joined type's identifier prefix, needed when the two differ. */
  prefix?: string;
  source?: string;
}

/** A part of one domain with the name it has in this world. The domain description is not changed. */
export interface Rename {
  domain: string;
  kind: 'type' | 'property' | 'states' | 'relationship' | 'method' | 'role';
  label: string;
  /** The type a property, states or method is on. */
  type?: string;
  to: string;
  /** A renamed type's plural. */
  plural?: string;
  source?: string;
}

/** A role of one domain widened into others: the domains it also works in, and what it also reaches and runs there. */
export interface Widening {
  role: string;
  worksIn?: string[];
  reaches?: string[];
  runs?: string[];
  creates?: string[];
  edits?: string[];
  /** Sensitive properties of the types it reaches there that it also sees. */
  sees?: PropertyReference[];
  source?: string;
}

/** The joins: everything that touches more than one domain, named as it is in this world, and nothing of its own type. */
export interface Joins {
  same?: SameThing[];
  renames?: Rename[];
  relationships?: RelationshipDescription[];
  methods?: MethodDescription[];
  roles?: RoleDescription[];
  widens?: Widening[];
  people?: PersonDescription[];
  examples?: ExampleDescription[];
}

/** A world joined from domain descriptions: its own name, label and purpose, the descriptions it uses, and its joins. */
export interface JoinedWorldDescription {
  world: WorldDescription['world'];
  uses: WorldDescription[];
  joins?: Joins;
}

/** At most this many domain descriptions in a joined world (platform spec 3.1, Bounded). */
export const MAX_DOMAINS = LIMITS.domains;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const termOf = (words: string) =>
  words
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('')
    .toLowerCase();
const and = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Combines a joined world into one world description, or throws a DescriptionError naming every part that does not combine. */
export function combineWorld(input: unknown): WorldDescription {
  const reasons: string[] = [];
  const combined = new Combiner(reasons).combine(input);
  if (!combined || reasons.length) throw new DescriptionError(reasons);
  return combined;
}

/** Combines a joined world and compiles it, with the bounds of a joined world: a description's types for each area. */
export function compileJoinedWorld(input: unknown): CompiledWorld {
  const combined = combineWorld(input);
  const areas = combined.domains?.length ?? 1;
  return compileWorld(combined, { types: LIMITS.types * areas, list: LIMITS.list * areas });
}

/** One domain description as it is being joined: a copy, its area's label and its parts as they are named in this world. */
interface Area {
  label: string;
  d: WorldDescription;
}

class Combiner {
  constructor(private readonly reasons: string[]) {}

  private refuse(reason: string) {
    this.reasons.push(reason);
  }

  combine(input: unknown): WorldDescription | undefined {
    if (!isObject(input)) return void this.refuse('The joined world is not a JSON object');
    for (const k of Object.keys(input)) if (!['world', 'uses', 'joins'].includes(k)) this.refuse(`The joined world has an unknown part: ${k}`);
    if (!isObject(input.world)) return void this.refuse('The world is missing');
    if (!Array.isArray(input.uses) || !input.uses.length) return void this.refuse('The joined world uses no domain description');
    if (input.uses.length > MAX_DOMAINS) return void this.refuse(`The joined world uses more than ${MAX_DOMAINS} domain descriptions`);
    if (input.joins !== undefined && !isObject(input.joins)) return void this.refuse('The joins are not an object');
    const joins = clone((input.joins ?? {}) as Joins);
    for (const k of Object.keys(joins)) {
      if (!['same', 'renames', 'relationships', 'methods', 'roles', 'widens', 'people', 'examples'].includes(k)) this.refuse(`The joins have an unknown part: ${k}`);
      else if (!Array.isArray((joins as Record<string, unknown>)[k])) this.refuse(`The joins' ${k} are not a list`);
    }
    if (this.reasons.length) return undefined;

    // Each domain description is complete alone (platform spec 3.1): it must compile as a world of one domain.
    const areas: Area[] = [];
    (input.uses as unknown[]).forEach((u, i) => {
      const at = isObject(u) && isObject(u.world) && typeof u.world.label === 'string' ? u.world.label : `Domain description ${i + 1}`;
      try {
        compileWorld(u);
      } catch (e) {
        if (!(e instanceof DescriptionError)) throw e;
        for (const r of e.reasons) this.refuse(`${at}: ${r}`);
        return;
      }
      const d = clone(u as unknown as WorldDescription);
      if (d.domains?.length) return this.refuse(`${at} names domains of its own; a domain description is one area`);
      if (areas.some((a) => a.label === d.world.label)) return this.refuse(`Domain ${d.world.label} is used twice`);
      areas.push({ label: d.world.label, d });
    });
    if (this.reasons.length) return undefined;

    for (const r of joins.renames ?? []) this.rename(areas, r);
    for (const a of areas) {
      for (const t of a.d.types) t.domain = a.label;
      for (const r of a.d.roles) r.worksIn = [a.label];
    }
    for (const s of joins.same ?? []) this.join(areas, s);
    if (this.reasons.length) return undefined;
    this.clashes(areas);
    if (this.reasons.length) return undefined;

    const world = input.world as WorldDescription['world'];
    const combined: WorldDescription = {
      world,
      domains: areas.map((a) => ({ label: a.label, purpose: a.d.world.purpose, ...(a.d.world.source ? { source: a.d.world.source } : {}) })),
      types: areas.flatMap((a) => a.d.types),
      relationships: [...areas.flatMap((a) => a.d.relationships ?? []), ...(joins.relationships ?? [])],
      methods: [...areas.flatMap((a) => a.d.methods ?? []), ...(joins.methods ?? [])],
      roles: [...areas.flatMap((a) => a.d.roles), ...(joins.roles ?? [])],
      people: [],
      examples: [...areas.flatMap((a) => a.d.examples ?? []), ...(joins.examples ?? [])],
    };
    for (const w of joins.widens ?? []) this.widen(combined, w);
    // People are one by name, holding every role given them in any area or in the joins.
    const people = new Map<string, PersonDescription>();
    for (const p of [...areas.flatMap((a) => a.d.people), ...(joins.people ?? [])]) {
      const had = people.get(p.name);
      if (had) {
        had.roles = [...had.roles, ...p.roles.filter((r) => !had.roles.includes(r))];
        if (p.assignedTo) had.assignedTo = [...(had.assignedTo ?? []), ...p.assignedTo.filter((x) => !had.assignedTo?.includes(x))];
      }
      else people.set(p.name, clone(p));
    }
    combined.people = [...people.values()];
    for (const k of ['relationships', 'methods', 'examples'] as const) if (!combined[k]!.length) delete combined[k];
    return this.reasons.length ? undefined : combined;
  }

  private area(areas: Area[], where: string, label: string): Area | undefined {
    const a = areas.find((x) => x.label === label);
    if (!a) this.refuse(`${where}: there is no domain ${label} among those used`);
    return a;
  }

  /** A rename: the part takes its name in this world, and every mention of it in its own area follows. */
  private rename(areas: Area[], r: Rename) {
    const where = `Rename of ${r.kind} ${r.label} in ${r.domain}`;
    const a = this.area(areas, where, r.domain);
    if (!a) return;
    const d = a.d;
    const onType = (): TypeDescription | undefined => {
      const t = d.types.find((x) => x.label === r.type);
      if (!t) this.refuse(`${where}: ${r.domain} has no type ${r.type ?? '(none named)'}`);
      return t;
    };
    switch (r.kind) {
      case 'type': {
        const t = d.types.find((x) => x.label === r.label);
        if (!t) return this.refuse(`${where}: ${r.domain} has no such type`);
        retype(d, r.label, r.to);
        if (r.plural) t.plural = r.plural;
        return;
      }
      case 'property': {
        const t = onType();
        const p = t?.properties?.find((x) => x.label === r.label);
        if (!t) return;
        if (!p) return this.refuse(`${where}: type ${t.label} has no such property`);
        p.label = r.to;
        for (const role of d.roles) for (const x of [...(role.sees ?? []), ...(role.doesNotSee ?? [])]) if (x.type === t.label && x.property === r.label) x.property = r.to;
        for (const e of d.examples ?? []) if (e.type === t.label && e.properties && r.label in e.properties) {
          e.properties[r.to] = e.properties[r.label];
          delete e.properties[r.label];
        }
        return;
      }
      case 'states': {
        const t = onType();
        const s = t?.states?.find((x) => x.label === r.label);
        if (!t) return;
        if (!s) return this.refuse(`${where}: type ${t.label} has no such states`);
        s.label = r.to;
        for (const m of d.methods ?? []) if (m.on === t.label) {
          for (const n of m.needs ?? []) if (n.states === r.label) n.states = r.to;
          for (const x of m.moves) if (x.states === r.label) x.states = r.to;
        }
        for (const e of d.examples ?? []) if (e.type === t.label && e.states && r.label in e.states) {
          e.states[r.to] = e.states[r.label];
          delete e.states[r.label];
        }
        return;
      }
      case 'relationship': {
        const rel = d.relationships?.find((x) => x.label === r.label);
        if (!rel) return this.refuse(`${where}: ${r.domain} has no such relationship`);
        rel.label = r.to;
        for (const t of d.types) t.scopedBy = t.scopedBy?.map((x) => (x === r.label ? r.to : x));
        for (const e of d.examples ?? []) if (e.links && r.label in e.links) {
          e.links[r.to] = e.links[r.label];
          delete e.links[r.label];
        }
        return;
      }
      case 'method': {
        const m = d.methods?.find((x) => x.label === r.label);
        if (!m) return this.refuse(`${where}: ${r.domain} has no such method`);
        m.label = r.to;
        for (const role of d.roles) role.runs = role.runs?.map((x) => (x === r.label ? r.to : x));
        return;
      }
      case 'role': {
        const role = d.roles.find((x) => x.label === r.label);
        if (!role) return this.refuse(`${where}: ${r.domain} has no such role`);
        role.label = r.to;
        for (const p of d.people) p.roles = p.roles.map((x) => (x === r.label ? r.to : x));
        return;
      }
      default:
        this.refuse(`${where}: a rename is of a type, property, states, relationship, method or role`);
    }
  }

  /** Two types declared the same: the second merges into the first where they agree, and is refused where they do not. */
  private join(areas: Area[], s: SameThing) {
    const where = `${s.first?.type} in ${s.first?.domain} and ${s.second?.type} in ${s.second?.domain}`;
    if (!s.first || !s.second) return this.refuse('A declaration of the same thing names two types, first and second');
    if (s.first.domain === s.second.domain) return this.refuse(`${where}: are in one domain; only types of different domains are joined`);
    const a = this.area(areas, where, s.first.domain);
    const b = this.area(areas, where, s.second.domain);
    if (!a || !b) return;
    const x = a.d.types.find((t) => t.label === s.first.type);
    const y = b.d.types.find((t) => t.label === s.second.type);
    if (!x) return this.refuse(`${where}: ${a.label} has no type ${s.first.type}`);
    if (!y) return this.refuse(`${where}: ${b.label} has no type ${s.second.type}`);
    const name = x.label;
    const before = this.reasons.length;

    for (const p of y.properties ?? []) {
      const q = x.properties?.find((z) => z.label === p.label);
      if (x.states?.some((z) => z.label === p.label)) this.refuse(`${name}: ${a.label}'s ${p.label} is states and ${b.label}'s is a property`);
      else if (!q) (x.properties ??= []).push(p);
      else if (q.kind !== p.kind) this.refuse(`${name}: ${a.label}'s ${p.label} is ${article(q.kind)} and ${b.label}'s is ${article(p.kind)}`);
      else {
        // What protects people is kept from either (platform spec 3.1, Combining).
        if (p.deadline) q.deadline = true;
        if (p.addsUp) q.addsUp = true;
        if (p.sensitive) q.sensitive = true;
        if (p.identifiesPerson) q.identifiesPerson = true;
      }
    }
    if (y.personalData) x.personalData = true;
    if (y.scopeRoot) x.scopeRoot = true;
    if (y.scopedBy) {
      if (x.scopedBy && x.scopedBy.join('|') !== y.scopedBy.join('|')) {
        this.refuse(`${name}: ${a.label}'s belongs to its scope root along ${x.scopedBy.join(', ')} and ${b.label}'s along ${y.scopedBy.join(', ')}; it belongs along one`);
      } else x.scopedBy = y.scopedBy;
    }
    for (const st of y.states ?? []) {
      const sx = x.states?.find((z) => z.label === st.label);
      if (!sx) {
        if (x.properties?.some((p) => p.label === st.label)) this.refuse(`${name}: ${a.label}'s ${st.label} is a property and ${b.label}'s is states`);
        else (x.states ??= []).push(st);
        continue;
      }
      const values = (v: typeof st.values) => v.map((z) => `${z.label}${z.exit ? ' (exit)' : ''}`);
      if (Boolean(sx.classifies) !== Boolean(st.classifies)) {
        this.refuse(`${name}: ${a.label}'s ${st.label} ${sx.classifies ? 'classifies' : 'is a lifecycle'} and ${b.label}'s ${st.classifies ? 'classifies' : 'is a lifecycle'}`);
      } else if (values(sx.values).join('|') !== values(st.values).join('|')) {
        this.refuse(`${name}: ${a.label}'s ${st.label} is ${and(values(sx.values))} and ${b.label}'s is ${and(values(st.values))}; they must be the same values, in the same order`);
      }
    }
    let prefix = x.prefix;
    if (s.prefix !== undefined) {
      if (!/^[A-Z]{2,5}$/.test(s.prefix)) this.refuse(`${where}: the prefix ${s.prefix} is not two to five capital letters`);
      prefix = s.prefix;
    } else if (x.prefix !== y.prefix) {
      this.refuse(`${name}: ${a.label}'s prefix is ${x.prefix} and ${b.label}'s is ${y.prefix}; name the prefix the joined type takes`);
    }
    if (this.reasons.length > before) return;

    // The second's mentions in its own area follow the first's name, and its examples take the joined prefix.
    reprefix(a.d, x.label, x.prefix, prefix);
    reprefix(b.d, y.label, y.prefix, prefix);
    x.prefix = prefix;
    retype(b.d, y.label, x.label);
    b.d.types = b.d.types.filter((t) => t !== y);
    x.alsoIn = [...(x.alsoIn ?? []), b.label].filter((v, i, all) => all.indexOf(v) === i);
    if (s.source && !x.source) x.source = s.source;
  }

  /** Parts of different areas that would make one term, and were neither declared the same nor renamed apart. */
  private clashes(areas: Area[]) {
    const kinds: [string, (d: WorldDescription) => string[], (l: string) => string][] = [
      ['Type', (d) => d.types.map((t) => t.label), termOf],
      ['Relationship', (d) => (d.relationships ?? []).map((r) => r.label), termOf],
      ['Method', (d) => (d.methods ?? []).map((m) => m.label), termOf],
      ['Role', (d) => d.roles.map((r) => r.label), termOf],
    ];
    for (const [kind, labels, term] of kinds) {
      const seen = new Map<string, { label: string; area: string }>();
      for (const a of areas) for (const l of labels(a.d)) {
        const t = term(l);
        const had = seen.get(t);
        if (had && had.area !== a.label) {
          this.refuse(`${kind} ${had.label} in ${had.area} and ${kind.toLowerCase()} ${l} in ${a.label} make the same term: ${kind === 'Type' ? 'declare them the same or rename one' : 'rename one'}`);
        } else if (!had) seen.set(t, { label: l, area: a.label });
      }
    }
    const prefixes = new Map<string, { type: string; area: string }>();
    for (const a of areas) for (const t of a.d.types) {
      const had = prefixes.get(t.prefix);
      if (had && had.area !== a.label) this.refuse(`Type ${had.type} in ${had.area} and type ${t.label} in ${a.label} have one prefix, ${t.prefix}: declare them the same or rename one's prefix`);
      else if (!had) prefixes.set(t.prefix, { type: t.label, area: a.label });
    }
    const identifiers = new Map<string, string>();
    for (const a of areas) for (const e of a.d.examples ?? []) {
      const had = identifiers.get(e.identifier);
      if (had && had !== a.label) this.refuse(`Example ${e.identifier} is in ${had} and in ${a.label}: number one of them apart`);
      else identifiers.set(e.identifier, a.label);
    }
  }

  /** A domain's role widened by the joins: more domains it works in, and more it reaches, runs, creates and edits. */
  private widen(d: WorldDescription, w: Widening) {
    const role = d.roles.find((r) => r.label === w.role);
    if (!role) return this.refuse(`Widening of role ${w.role}: there is no such role`);
    const add = (have: string[] | undefined, more: string[] | undefined) => [...(have ?? []), ...(more ?? []).filter((x) => !(have ?? []).includes(x))];
    role.worksIn = add(role.worksIn, w.worksIn);
    role.reaches = add(role.reaches, w.reaches);
    for (const k of ['runs', 'creates', 'edits'] as const) if (w[k]?.length) role[k] = add(role[k], w[k]);
    for (const x of w.sees ?? []) if (!role.sees?.some((y) => y.type === x.type && y.property === x.property)) (role.sees ??= []).push(x);
  }
}

const article = (kind: string) => (kind === 'text' ? 'text' : `a ${kind}`);

/** Every mention of a type in one area follows its new name. */
function retype(d: WorldDescription, from: string, to: string) {
  if (from === to) return;
  for (const t of d.types) if (t.label === from) t.label = to;
  for (const r of d.relationships ?? []) {
    if (r.from === from) r.from = to;
    if (r.to === from) r.to = to;
  }
  for (const m of d.methods ?? []) if (m.on === from) m.on = to;
  for (const r of d.roles) for (const k of ['reaches', 'creates', 'edits'] as const) r[k] = r[k]?.map((x) => (x === from ? to : x)) as string[];
  for (const r of d.roles) for (const x of [...(r.sees ?? []), ...(r.doesNotSee ?? [])]) if (x.type === from) x.type = to;
  for (const e of d.examples ?? []) if (e.type === from) e.type = to;
}

/** A type's examples in one area take a new prefix, and the links to them follow. */
function reprefix(d: WorldDescription, type: string, from: string, to: string) {
  if (from === to) return;
  const map = new Map<string, string>();
  for (const e of d.examples ?? []) if (e.type === type && e.identifier.startsWith(`${from}-`)) {
    const next = `${to}-${e.identifier.slice(from.length + 1)}`;
    map.set(e.identifier, next);
    e.identifier = next;
  }
  for (const e of d.examples ?? []) for (const [k, v] of Object.entries(e.links ?? {})) {
    e.links![k] = Array.isArray(v) ? v.map((x) => map.get(x) ?? x) : (map.get(v) ?? v);
  }
  for (const p of d.people) p.assignedTo = p.assignedTo?.map((x) => map.get(x) ?? x);
}
