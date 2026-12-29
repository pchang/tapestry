import { NS } from './ontology';

/**
 * From a description (platform spec 3.1): a world description, one JSON document of words, compiled into Turtle in the
 * platform vocabulary and a seed graph. The compiler is an allowlist: every term it writes is one the platform defines or
 * one it makes from the description's words, and every value is written as an escaped literal, so nothing in a
 * description is ever passed through as Turtle. The same description always compiles to the same text.
 */

/** A world description in its fixed form. Every name is words as a person reads them, never a term. */
export interface WorldDescription {
  world: { name: string; label: string; purpose: string; source?: string };
  /** The areas of work the world spans, if more than one. Without them, the world is one domain, named by its label. */
  domains?: DomainDescription[];
  types: TypeDescription[];
  relationships?: RelationshipDescription[];
  methods?: MethodDescription[];
  roles: RoleDescription[];
  people: PersonDescription[];
  examples?: ExampleDescription[];
}

export type PropertyKind = 'text' | 'number' | 'whole number' | 'date';

/** An area of work within the world (platform spec 3.1, From a description, Domains). It stays one world with the others. */
export interface DomainDescription {
  label: string;
  purpose: string;
  source?: string;
}

export interface TypeDescription {
  label: string;
  plural: string;
  purpose: string;
  /** Two to five capital letters, such as CLM. */
  prefix: string;
  /** The domain it belongs to: given exactly when the description names domains. */
  domain?: string;
  /** Other domains it is also listed in, for the roles that work there, as a type two domains share once joined is (platform spec 3.1, Domains described apart, and joined). */
  alsoIn?: string[];
  properties?: PropertyDescription[];
  states?: StatesDescription[];
  /** True when its objects hold personal data about people (platform spec 3.3): a role reaches them only by naming the type. */
  personalData?: boolean;
  /** True when its objects are roots of scope, such as sites, which an assignment names. */
  scopeRoot?: boolean;
  /** How its objects belong to a root of scope: relationship labels in order, each from the type reached so far, ending at a root. */
  scopedBy?: string[];
  source?: string;
}

export interface PropertyDescription {
  label: string;
  kind: PropertyKind;
  deadline?: boolean;
  /** True when a number's total over several objects means something, such as an amount; a score or an age does not add up. */
  addsUp?: boolean;
  /** True when only the roles that see it (RoleDescription.sees) see its values. */
  sensitive?: boolean;
  /** True when its value identifies a person, such as a name: given to a model as withheld. Only on a type that holds personal data. */
  identifiesPerson?: boolean;
  source?: string;
}

/** A property of a type, named by the type's label and its own. */
export interface PropertyReference {
  type: string;
  property: string;
}

export interface StatesDescription {
  label: string;
  /** In order: a lifecycle starts at the first. */
  values: { label: string; exit?: boolean; source?: string }[];
  /** True when the dimension classifies its objects, chosen when one is created, rather than being a lifecycle. */
  classifies?: boolean;
  source?: string;
}

export interface RelationshipDescription {
  label: string;
  inverse: string;
  from: string;
  to: string;
  /** True when an object links to at most one. */
  one?: boolean;
  /** True when an object of `from` is part of the one it links to. */
  partOf?: boolean;
  source?: string;
}

export interface MethodDescription {
  label: string;
  purpose: string;
  on: string;
  inputs?: { label: string; kind: PropertyKind; source?: string }[];
  needs?: { states: string; values: string[]; source?: string }[];
  moves: { states: string; to: string; source?: string }[];
  /** The meaning of the signature it needs, such as approval; without it, it needs none. */
  signature?: string;
  /** A label, such as "submitted by", under which it records the person who ran it on its object. */
  records?: string;
  /** Labels recorded on its type by methods (records): the people they name may not run it (separation of duties). */
  notBy?: string[];
  source?: string;
}

export interface RoleDescription {
  label: string;
  purpose: string;
  reaches: string[];
  runs?: string[];
  creates?: string[];
  edits?: string[];
  /** The domains it works in, the first the one it is mainly in: given exactly when the description names domains. */
  worksIn?: string[];
  /** True when it reaches no type that holds personal data. */
  readsNoPersonalData?: boolean;
  /** True when it acts only within its holders' assignments, on roots of scope and what belongs to them. */
  scoped?: boolean;
  /** Sensitive properties of types it reaches that it sees. */
  sees?: PropertyReference[];
  /** Properties of types it reaches that are withheld from it. */
  doesNotSee?: PropertyReference[];
  source?: string;
}

export interface PersonDescription {
  name: string;
  roles: string[];
  /** The example roots of scope they are assigned to, by identifier: needed when they hold a scoped role. */
  assignedTo?: string[];
  source?: string;
}

export interface ExampleDescription {
  type: string;
  identifier: string;
  properties?: Record<string, string | number>;
  states?: Record<string, string>;
  links?: Record<string, string | string[]>;
  source?: string;
}

/** A compiled world: its name in addresses, its namespaces and its Turtle, the ontology and the seed graph. */
export interface CompiledWorld {
  name: string;
  label: string;
  /** The ontology's own address, which carries the world's namespaces and, once published, its look. */
  iri: string;
  namespace: string;
  stateNamespace: string;
  ontology: string;
  seed: string;
}

/** A description that does not compile, with every reason, each naming the part it comes from. */
export class DescriptionError extends Error {
  constructor(readonly reasons: string[]) {
    super(`The world description does not compile:\n- ${reasons.join('\n- ')}`);
  }
}

/** Bounds on a description (platform spec 3.1, The form), so it cannot be made to exhaust the gateway. */
export const LIMITS = { domains: 12, types: 40, examples: 200, people: 20, text: 2000, list: 100 } as const;

/** What a joined world may hold more of than one description: a description's types and parts for each area it joins. */
export interface CompileOptions {
  types?: number;
  list?: number;
}

const BASE = 'https://w3id.org/pablo-platform/worlds/';
const WORLD_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PREFIX = /^[A-Z]{2,5}$/;
const IDENTIFIER = /^([A-Z]{2,5})-([1-9][0-9]{0,5})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Half of a character, which no text may hold, since it cannot be written as a literal. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const KINDS: Record<PropertyKind, string> = { text: 'string', number: 'decimal', 'whole number': 'integer', date: 'date' };
/** The prefix a compiled world's titles use for its own terms (platform spec section 2, Title). */
const WORLD_PREFIX = 'w';

/** The letters and digits of words, as they are written in a term: each word capitalized, joined. */
function pascal(words: string): string {
  return words
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}
const camel = (words: string) => {
  const p = pascal(words);
  return p.charAt(0).toLowerCase() + p.slice(1);
};

/** A string as a Turtle literal: escaped, never passed through. */
const lit = (text: string) => JSON.stringify(text);
const typed = (text: string, datatype: string) => `${lit(text)}^^<${NS.xsd}${datatype}>`;
const ref = (iri: string) => `<${iri}>`;
const P = (local: string) => ref(`${NS.p}${local}`);

/** Compiles a world description, or throws a DescriptionError naming every part that does not compile. */
export function compileWorld(input: unknown, options: CompileOptions = {}): CompiledWorld {
  const reasons: string[] = [];
  const d = shape(input, reasons, options);
  if (!d) throw new DescriptionError(reasons);
  const c = new Compiler(d, reasons);
  const world = c.compile();
  if (reasons.length) throw new DescriptionError(reasons);
  return world;
}

// ---------------------------------------------------------------- the form, checked before anything is made of it

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Checks the description's form: the parts it must have, their kinds and the bounds. Unknown fields are refused. */
function shape(input: unknown, reasons: string[], options: CompileOptions = {}): WorldDescription | undefined {
  const maxList = options.list ?? LIMITS.list;
  if (!isObject(input)) {
    reasons.push('The description is not a JSON object');
    return undefined;
  }
  const text = (where: string, v: unknown, required = true): boolean => {
    if (v === undefined && !required) return true;
    if (typeof v !== 'string' || !v.trim()) {
      reasons.push(`${where} is missing`);
      return false;
    }
    if (v.length > LIMITS.text) reasons.push(`${where} is longer than ${LIMITS.text} characters`);
    if (LONE_SURROGATE.test(v)) reasons.push(`${where} is not well-formed text`);
    return true;
  };
  const words = (where: string, v: unknown): boolean => {
    if (!text(where, v)) return false;
    if (!/[A-Za-z0-9]/.test((v as string).normalize('NFD'))) reasons.push(`${where} needs at least one letter or digit from A to Z`);
    else if ((v as string).length > 80) reasons.push(`${where} is longer than 80 characters`);
    return true;
  };
  const only = (where: string, o: Record<string, unknown>, allowed: string[]) => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) reasons.push(`${where} has an unknown part: ${k}`);
  };
  const list = (where: string, v: unknown, required: boolean, max: number = maxList): unknown[] => {
    if (v === undefined && !required) return [];
    if (!Array.isArray(v)) {
      reasons.push(`${where} is missing`);
      return [];
    }
    if (v.length > max) reasons.push(`${where} has more than ${max}`);
    return v;
  };
  const wordsList = (where: string, v: unknown, required = false) => list(where, v, required).forEach((x, i) => words(`${where} ${i + 1}`, x));
  const kind = (where: string, v: unknown) => {
    if (!(typeof v === 'string' && v in KINDS)) reasons.push(`${where} is not one of ${Object.keys(KINDS).join(', ')}`);
  };
  const flag = (where: string, o: Record<string, unknown>, k: string, what = k) => {
    if (o[k] !== undefined && typeof o[k] !== 'boolean') reasons.push(`${where}: ${what} is not true or false`);
  };
  const references = (where: string, v: unknown) =>
    list(where, v, false).forEach((x, i) => {
      if (!isObject(x)) return reasons.push(`${where} ${i + 1} is not an object`);
      only(`${where} ${i + 1}`, x, ['type', 'property']);
      words(`${where} ${i + 1}'s type`, x.type);
      words(`${where} ${i + 1}'s property`, x.property);
    });

  only('The description', input, ['world', 'domains', 'types', 'relationships', 'methods', 'roles', 'people', 'examples']);
  if (!isObject(input.world)) reasons.push('The world is missing');
  else {
    only('The world', input.world, ['name', 'label', 'purpose', 'source']);
    if (typeof input.world.name !== 'string' || !WORLD_NAME.test(input.world.name)) reasons.push("The world's name is not lowercase letters, digits and hyphens, at most 63");
    words("The world's label", input.world.label);
    text("The world's purpose", input.world.purpose);
    text("The world's source", input.world.source, false);
  }
  list('Domains', input.domains, false, LIMITS.domains).forEach((dm, i) => {
    if (!isObject(dm)) return reasons.push(`Domain ${i + 1} is not an object`);
    only(`Domain ${i + 1}`, dm, ['label', 'purpose', 'source']);
    const at = typeof dm.label === 'string' ? `Domain ${dm.label}` : `Domain ${i + 1}`;
    words(`${at}: its label`, dm.label);
    text(`${at}: its purpose`, dm.purpose);
    text(`${at}: its source`, dm.source, false);
  });
  const types = list('Types', input.types, true, options.types ?? LIMITS.types);
  if (Array.isArray(input.types) && !types.length) reasons.push('The description has no types');
  types.forEach((t, i) => {
    const where = `Type ${i + 1}`;
    if (!isObject(t)) return reasons.push(`${where} is not an object`);
    only(where, t, ['label', 'plural', 'purpose', 'prefix', 'domain', 'alsoIn', 'properties', 'states', 'personalData', 'scopeRoot', 'scopedBy', 'source']);
    const at = typeof t.label === 'string' ? `Type ${t.label}` : where;
    words(`${at}: its label`, t.label);
    words(`${at}: its plural`, t.plural);
    text(`${at}: its purpose`, t.purpose);
    text(`${at}: its source`, t.source, false);
    if (t.domain !== undefined) words(`${at}: its domain`, t.domain);
    wordsList(`${at}: the other domains it is listed in`, t.alsoIn);
    flag(at, t, 'personalData', 'personal data');
    flag(at, t, 'scopeRoot', 'scope root');
    wordsList(`${at}: the relationships to its scope root`, t.scopedBy);
    if (Array.isArray(t.scopedBy) && !t.scopedBy.length) reasons.push(`${at}: the relationships to its scope root are empty`);
    if (typeof t.prefix !== 'string' || !PREFIX.test(t.prefix)) reasons.push(`${at}: its identifier prefix is not two to five capital letters`);
    list(`${at}: its properties`, t.properties, false).forEach((p, j) => {
      if (!isObject(p)) return reasons.push(`${at}: property ${j + 1} is not an object`);
      only(`${at}: property ${j + 1}`, p, ['label', 'kind', 'deadline', 'addsUp', 'sensitive', 'identifiesPerson', 'source']);
      flag(`${at}: property ${String(p.label)}`, p, 'sensitive');
      flag(`${at}: property ${String(p.label)}`, p, 'identifiesPerson', 'identifies a person');
      words(`${at}: property ${j + 1}'s label`, p.label);
      kind(`${at}: property ${String(p.label ?? j + 1)}'s kind`, p.kind);
      if (p.deadline !== undefined && typeof p.deadline !== 'boolean') reasons.push(`${at}: property ${String(p.label)}: deadline is not true or false`);
      if (p.deadline && p.kind !== 'date') reasons.push(`${at}: property ${String(p.label)} is a deadline but not a date`);
      if (p.addsUp !== undefined && typeof p.addsUp !== 'boolean') reasons.push(`${at}: property ${String(p.label)}: addsUp is not true or false`);
      if (p.addsUp && p.kind !== 'number' && p.kind !== 'whole number') reasons.push(`${at}: property ${String(p.label)} adds up but is not a number`);
      text(`${at}: property ${String(p.label)}'s source`, p.source, false);
    });
    list(`${at}: its states`, t.states, false).forEach((s, j) => {
      if (!isObject(s)) return reasons.push(`${at}: states ${j + 1} is not an object`);
      only(`${at}: states ${j + 1}`, s, ['label', 'values', 'classifies', 'source']);
      words(`${at}: states ${j + 1}'s label`, s.label);
      if (s.classifies !== undefined && typeof s.classifies !== 'boolean') reasons.push(`${at}: ${String(s.label)}: classifies is not true or false`);
      text(`${at}: ${String(s.label)}'s source`, s.source, false);
      const values = list(`${at}: ${String(s.label)}'s values`, s.values, true);
      if (Array.isArray(s.values) && values.length < 2) reasons.push(`${at}: ${String(s.label)} has fewer than two values`);
      values.forEach((v, k) => {
        if (!isObject(v)) return reasons.push(`${at}: ${String(s.label)}: value ${k + 1} is not an object`);
        only(`${at}: ${String(s.label)}: value ${k + 1}`, v, ['label', 'exit', 'source']);
        words(`${at}: ${String(s.label)}: value ${k + 1}'s label`, v.label);
        if (v.exit !== undefined && typeof v.exit !== 'boolean') reasons.push(`${at}: ${String(s.label)}: ${String(v.label)}: exit is not true or false`);
        text(`${at}: ${String(s.label)}: ${String(v.label)}'s source`, v.source, false);
      });
    });
  });
  list('Relationships', input.relationships, false).forEach((r, i) => {
    if (!isObject(r)) return reasons.push(`Relationship ${i + 1} is not an object`);
    only(`Relationship ${i + 1}`, r, ['label', 'inverse', 'from', 'to', 'one', 'partOf', 'source']);
    const at = typeof r.label === 'string' ? `Relationship ${r.label}` : `Relationship ${i + 1}`;
    for (const k of ['label', 'inverse', 'from', 'to']) words(`${at}: its ${k}`, r[k]);
    for (const k of ['one', 'partOf']) if (r[k] !== undefined && typeof r[k] !== 'boolean') reasons.push(`${at}: ${k} is not true or false`);
    text(`${at}: its source`, r.source, false);
  });
  list('Methods', input.methods, false).forEach((m, i) => {
    if (!isObject(m)) return reasons.push(`Method ${i + 1} is not an object`);
    only(`Method ${i + 1}`, m, ['label', 'purpose', 'on', 'inputs', 'needs', 'moves', 'signature', 'records', 'notBy', 'source']);
    const at = typeof m.label === 'string' ? `Method ${m.label}` : `Method ${i + 1}`;
    words(`${at}: its label`, m.label);
    text(`${at}: its purpose`, m.purpose);
    words(`${at}: the type it is on`, m.on);
    text(`${at}: its source`, m.source, false);
    text(`${at}: the meaning of its signature`, m.signature, false);
    if (m.records !== undefined) words(`${at}: what it records`, m.records);
    wordsList(`${at}: who may not run it`, m.notBy);
    list(`${at}: its inputs`, m.inputs, false).forEach((x, j) => {
      if (!isObject(x)) return reasons.push(`${at}: input ${j + 1} is not an object`);
      only(`${at}: input ${j + 1}`, x, ['label', 'kind', 'source']);
      words(`${at}: input ${j + 1}'s label`, x.label);
      kind(`${at}: input ${String(x.label ?? j + 1)}'s kind`, x.kind);
      text(`${at}: input ${String(x.label)}'s source`, x.source, false);
    });
    list(`${at}: what it needs`, m.needs, false).forEach((n, j) => {
      if (!isObject(n)) return reasons.push(`${at}: need ${j + 1} is not an object`);
      only(`${at}: need ${j + 1}`, n, ['states', 'values', 'source']);
      words(`${at}: need ${j + 1}'s states`, n.states);
      const values = list(`${at}: need ${j + 1}'s values`, n.values, true);
      if (Array.isArray(n.values) && !values.length) reasons.push(`${at}: need ${j + 1} has no values`);
      values.forEach((v, k) => words(`${at}: need ${j + 1}'s value ${k + 1}`, v));
      text(`${at}: need ${j + 1}'s source`, n.source, false);
    });
    const moves = list(`${at}: what it moves`, m.moves, true);
    if (Array.isArray(m.moves) && !moves.length) reasons.push(`${at} moves nothing`);
    moves.forEach((x, j) => {
      if (!isObject(x)) return reasons.push(`${at}: move ${j + 1} is not an object`);
      only(`${at}: move ${j + 1}`, x, ['states', 'to', 'source']);
      words(`${at}: move ${j + 1}'s states`, x.states);
      words(`${at}: move ${j + 1}'s value`, x.to);
      text(`${at}: move ${j + 1}'s source`, x.source, false);
    });
  });
  const roles = list('Roles', input.roles, true);
  if (Array.isArray(input.roles) && !roles.length) reasons.push('The description has no roles');
  roles.forEach((r, i) => {
    if (!isObject(r)) return reasons.push(`Role ${i + 1} is not an object`);
    only(`Role ${i + 1}`, r, ['label', 'purpose', 'reaches', 'runs', 'creates', 'edits', 'worksIn', 'readsNoPersonalData', 'scoped', 'sees', 'doesNotSee', 'source']);
    const at = typeof r.label === 'string' ? `Role ${r.label}` : `Role ${i + 1}`;
    words(`${at}: its label`, r.label);
    text(`${at}: its purpose`, r.purpose);
    wordsList(`${at}: the types it reaches`, r.reaches, true);
    wordsList(`${at}: the methods it runs`, r.runs);
    wordsList(`${at}: the types it creates`, r.creates);
    wordsList(`${at}: the types it edits`, r.edits);
    wordsList(`${at}: the domains it works in`, r.worksIn);
    flag(at, r, 'readsNoPersonalData', 'reads no personal data');
    flag(at, r, 'scoped');
    references(`${at}: what it sees`, r.sees);
    references(`${at}: what is withheld from it`, r.doesNotSee);
    text(`${at}: its source`, r.source, false);
  });
  list('People', input.people, true, LIMITS.people).forEach((p, i) => {
    if (!isObject(p)) return reasons.push(`Person ${i + 1} is not an object`);
    only(`Person ${i + 1}`, p, ['name', 'roles', 'assignedTo', 'source']);
    const at = typeof p.name === 'string' ? `Person ${p.name}` : `Person ${i + 1}`;
    words(`${at}: their name`, p.name);
    wordsList(`${at}: their roles`, p.roles, true);
    if (Array.isArray(p.roles) && !p.roles.length) reasons.push(`${at} holds no role`);
    list(`${at}: where they are assigned`, p.assignedTo, false).forEach((x, j) => text(`${at}: where they are assigned ${j + 1}`, x));
    text(`${at}: their source`, p.source, false);
  });
  list('Examples', input.examples, false, LIMITS.examples).forEach((e, i) => {
    if (!isObject(e)) return reasons.push(`Example ${i + 1} is not an object`);
    only(`Example ${i + 1}`, e, ['type', 'identifier', 'properties', 'states', 'links', 'source']);
    const at = typeof e.identifier === 'string' ? `Example ${e.identifier}` : `Example ${i + 1}`;
    words(`${at}: its type`, e.type);
    if (typeof e.identifier !== 'string' || !IDENTIFIER.test(e.identifier)) reasons.push(`${at}: its identifier is not a prefix and a number, such as CLM-1`);
    text(`${at}: its source`, e.source, false);
    for (const k of ['properties', 'states', 'links']) {
      const part = e[k];
      if (part === undefined) continue;
      if (!isObject(part)) {
        reasons.push(`${at}: its ${k} are not an object`);
        continue;
      }
      if (Object.keys(part).length > LIMITS.list) reasons.push(`${at}: it has more than ${LIMITS.list} ${k}`);
      for (const [name, v] of Object.entries(part)) {
        words(`${at}: ${k.slice(0, -1)} ${name}`, name);
        if (k === 'properties' && typeof v === 'number') {
          if (!Number.isFinite(v)) reasons.push(`${at}: ${name} is not a number`);
        } else if (k === 'links' && Array.isArray(v)) {
          if (v.length > LIMITS.list) reasons.push(`${at}: ${name} links to more than ${LIMITS.list}`);
          v.forEach((x, j) => text(`${at}: ${name} ${j + 1}`, x));
        } else text(`${at}: ${name}`, v);
      }
    }
  });
  return reasons.length ? undefined : (input as unknown as WorldDescription);
}

// ---------------------------------------------------------------- compiling

interface Dimension {
  description: StatesDescription;
  iri: string;
  scheme: string;
  values: Map<string, { iri: string; order: number; exit: boolean }>;
}

interface Type {
  description: TypeDescription;
  iri: string;
  local: string;
  properties: Map<string, { iri: string; kind: PropertyKind; deadline: boolean; addsUp: boolean; label: string; sensitive: boolean; identifiesPerson: boolean }>;
  dimensions: Map<string, Dimension>;
  /** Every property-like term of the type, by term, so two parts never make the same one. */
  terms: Map<string, string>;
  /** The people its methods record, by label, such as "submitted by". */
  recorded: Map<string, string>;
  /** The relationships, in order, from it to a root of scope. */
  scopePath?: string[];
}

class Compiler {
  private readonly ns: string;
  private readonly terms: string;
  private readonly shapes: string;
  private readonly types = new Map<string, Type>();
  private readonly relationships = new Map<string, { description: RelationshipDescription; iri: string; from: Type; to: Type }>();
  private readonly methods = new Map<string, { description: MethodDescription; iri: string; on: Type }>();
  private readonly roles = new Map<string, { description: RoleDescription; iri: string }>();
  /** The world's domains by label; with none named, the one domain the world is, under its own label. */
  private readonly domains = new Map<string, { description: DomainDescription; iri: string }>();

  constructor(
    private readonly d: WorldDescription,
    private readonly reasons: string[],
  ) {
    this.ns = `${BASE}${d.world.name}#`;
    this.terms = `${BASE}${d.world.name}/term#`;
    this.shapes = `${BASE}${d.world.name}/shape#`;
  }

  private refuse(reason: string) {
    this.reasons.push(reason);
  }

  /** Each part's term, once: two parts of one kind that make the same term are refused. */
  private claim(kind: string, label: string, term: string, taken: Map<string, string>): boolean {
    const by = taken.get(term);
    if (by !== undefined) {
      this.refuse(by === label ? `${kind} ${label} is given twice` : `${kind} ${label} and ${kind.toLowerCase()} ${by} make the same term; name them apart`);
      return false;
    }
    taken.set(term, label);
    return true;
  }

  private type(where: string, label: string): Type | undefined {
    const t = this.types.get(label);
    if (!t) this.refuse(`${where}: there is no type ${label}`);
    return t;
  }

  compile(): CompiledWorld {
    this.read();
    const ontology = this.reasons.length ? '' : this.ontology();
    const seed = this.reasons.length ? '' : this.seed();
    return { name: this.d.world.name, label: this.d.world.label, iri: `${BASE}${this.d.world.name}`, namespace: this.ns, stateNamespace: this.terms, ontology, seed };
  }

  /** The domain a part names, refused when the description gives no such domain. */
  private domain(where: string, label: string): string | undefined {
    const found = this.domains.get(label);
    if (!found) this.refuse(`${where}: there is no domain ${label}`);
    return found?.iri;
  }

  /** Names every part and checks every reference between them. */
  private read() {
    const named = this.d.domains ?? [];
    const domainTerms = new Map<string, string>();
    for (const dm of named) {
      const local = `_domain-${pascal(dm.label)}`;
      if (this.claim('Domain', dm.label, local, domainTerms)) this.domains.set(dm.label, { description: dm, iri: `${this.ns}${local}` });
    }
    // Domains are named for every type and role, or for none (platform spec 3.1, From a description, Domains).
    for (const t of this.d.types) {
      if (named.length && t.domain === undefined) this.refuse(`Type ${t.label}: names no domain; with domains, each type is in one`);
      else if (!named.length && t.domain !== undefined) this.refuse(`Type ${t.label}: names domain ${t.domain}, but the description names no domains`);
      else if (t.domain !== undefined) this.domain(`Type ${t.label}`, t.domain);
      for (const dm of t.alsoIn ?? []) {
        if (dm === t.domain) this.refuse(`Type ${t.label}: is listed in ${dm}, its own domain, again`);
        else this.domain(`Type ${t.label}: also listed in`, dm);
      }
    }
    for (const r of this.d.roles) {
      if (named.length && !r.worksIn?.length) this.refuse(`Role ${r.label}: names no domain it works in; with domains, each role works in at least one`);
      else if (!named.length && r.worksIn?.length) this.refuse(`Role ${r.label}: works in ${r.worksIn.join(', ')}, but the description names no domains`);
      else if (r.worksIn) {
        const seen = new Set<string>();
        for (const dm of r.worksIn) {
          if (seen.has(dm)) this.refuse(`Role ${r.label}: works in ${dm} twice`);
          seen.add(dm);
          this.domain(`Role ${r.label}`, dm);
        }
      }
    }
    for (const dm of named) if (!this.d.types.some((t) => t.domain === dm.label)) this.refuse(`Domain ${dm.label}: no type is in it`);
    const typeTerms = new Map<string, string>();
    const prefixes = new Map<string, string>();
    for (const t of this.d.types) {
      const local = pascal(t.label);
      if (!this.claim('Type', t.label, local, typeTerms)) continue;
      const other = prefixes.get(t.prefix);
      if (other) this.refuse(`Type ${t.label}: its prefix ${t.prefix} is also type ${other}'s`);
      prefixes.set(t.prefix, t.label);
      const propertyTerms = new Map<string, string>();
      const type: Type = { description: t, iri: `${this.ns}${local}`, local, properties: new Map(), dimensions: new Map(), terms: propertyTerms, recorded: new Map() };
      for (const p of t.properties ?? []) {
        const iri = `${this.ns}${camel(t.label)}${pascal(p.label)}`;
        if (!this.claim(`Type ${t.label}: property`, p.label, iri, propertyTerms)) continue;
        type.properties.set(p.label, { iri, kind: p.kind, deadline: Boolean(p.deadline), addsUp: Boolean(p.addsUp), label: p.label, sensitive: Boolean(p.sensitive), identifiesPerson: Boolean(p.identifiesPerson) });
        // Only a type that holds personal data has a property that identifies a person (platform spec 3.1, Personal data).
        if (p.identifiesPerson && !t.personalData) this.refuse(`Type ${t.label}: property ${p.label} identifies a person, but ${t.label} does not hold personal data`);
      }
      for (const s of t.states ?? []) {
        const iri = `${this.ns}${camel(t.label)}${pascal(s.label)}`;
        if (!this.claim(`Type ${t.label}: property or states`, s.label, iri, propertyTerms)) continue;
        const scheme = `${this.terms}${local}${pascal(s.label)}`;
        const dim: Dimension = { description: s, iri, scheme, values: new Map() };
        const valueTerms = new Map<string, string>();
        s.values.forEach((v, i) => {
          const value = `${scheme}-${camel(v.label)}`;
          if (this.claim(`Type ${t.label}: ${s.label}: value`, v.label, value, valueTerms)) dim.values.set(v.label, { iri: value, order: i + 1, exit: Boolean(v.exit) });
        });
        if (s.classifies && s.values.some((v) => v.exit)) this.refuse(`Type ${t.label}: ${s.label} classifies its objects, so it has no exits`);
        if (!s.classifies && s.values[0]?.exit) this.refuse(`Type ${t.label}: ${s.label} starts at ${s.values[0].label}, which is an exit`);
        type.dimensions.set(s.label, dim);
      }
      this.types.set(t.label, type);
    }

    const relationshipTerms = new Map<string, string>();
    for (const r of this.d.relationships ?? []) {
      const where = `Relationship ${r.label}`;
      const from = this.type(where, r.from);
      const to = this.type(where, r.to);
      const iri = `${this.ns}${camel(r.label)}`;
      if (!this.claim('Relationship', r.label, iri, relationshipTerms)) continue;
      for (const t of this.types.values()) {
        for (const p of [...t.properties.values(), ...[...t.dimensions.values()].map((x) => ({ iri: x.iri }))]) {
          if (p.iri === iri) this.refuse(`${where} makes the same term as a property of type ${t.description.label}; name them apart`);
        }
      }
      if (from && to) this.relationships.set(r.label, { description: r, iri, from, to });
    }

    this.readScope();

    const methodTerms = new Map<string, string>();
    for (const m of this.d.methods ?? []) {
      const where = `Method ${m.label}`;
      const on = this.type(where, m.on);
      const local = pascal(m.label);
      if (!this.claim('Method', m.label, local, methodTerms)) continue;
      if (this.types.has(m.label) || [...this.types.values()].some((t) => t.local === local)) this.refuse(`${where} makes the same term as a type; name them apart`);
      if (!on) continue;
      const inputTerms = new Map<string, string>();
      for (const x of m.inputs ?? []) this.claim(`${where}: input`, x.label, camel(x.label), inputTerms);
      const needed = new Set<string>();
      for (const n of m.needs ?? []) {
        const dim = on.dimensions.get(n.states);
        if (!dim) {
          this.refuse(`${where}: type ${on.description.label} has no states ${n.states}`);
          continue;
        }
        if (needed.has(n.states)) this.refuse(`${where} needs ${n.states} twice; give its values once`);
        needed.add(n.states);
        for (const v of n.values) if (!dim.values.has(v)) this.refuse(`${where}: needs ${n.states} to be ${v}, which ${n.states} does not have`);
      }
      const moved = new Set<string>();
      for (const x of m.moves) {
        const dim = on.dimensions.get(x.states);
        if (!dim) {
          this.refuse(`${where}: type ${on.description.label} has no states ${x.states}`);
          continue;
        }
        if (dim.description.classifies) this.refuse(`${where}: ${x.states} classifies its objects, so no method moves it; it is chosen when one is created`);
        if (moved.has(x.states)) this.refuse(`${where} moves ${x.states} twice`);
        moved.add(x.states);
        if (!dim.values.has(x.to)) this.refuse(`${where}: moves ${x.states} to ${x.to}, which ${x.states} does not have`);
        const need = m.needs?.find((n) => n.states === x.states);
        if (need && need.values.length === 1 && need.values[0] === x.to) this.refuse(`${where}: needs ${x.states} to be ${x.to} and moves it there, so it changes nothing`);
      }
      // Who ran it, recorded on its object as a person, which no form edits (platform spec 3.1, Effect).
      if (m.records !== undefined && !on.recorded.has(m.records)) {
        const iri = `${this.ns}${camel(on.description.label)}${pascal(m.records)}`;
        const relationship = [...this.relationships.values()].find((r) => r.iri === iri);
        if (relationship) this.refuse(`${where}: records ${m.records}, which makes the same term as relationship ${relationship.description.label}; name them apart`);
        else if (this.claim(`Type ${on.description.label}: property or record`, m.records, iri, on.terms)) on.recorded.set(m.records, iri);
      }
      this.methods.set(m.label, { description: m, iri: `${this.ns}${local}`, on });
    }
    // Separation of duties: a method is kept from a person its type records (platform spec 3.1, Methods).
    for (const m of this.methods.values()) {
      const seen = new Set<string>();
      for (const by of m.description.notBy ?? []) {
        if (seen.has(by)) this.refuse(`Method ${m.description.label}: is kept from ${by} twice`);
        seen.add(by);
        if (!m.on.recorded.has(by)) this.refuse(`Method ${m.description.label}: is kept from the person ${by}, but no method on ${m.on.description.label} records ${by}`);
      }
    }

    const roleTerms = new Map<string, string>();
    for (const r of this.d.roles) {
      const where = `Role ${r.label}`;
      const local = pascal(r.label);
      if (!this.claim('Role', r.label, local, roleTerms)) continue;
      if ([...this.types.values()].some((t) => t.local === local) || [...this.methods.values()].some((m) => m.iri === `${this.ns}${local}`)) {
        this.refuse(`${where} makes the same term as a type or method; name them apart`);
      }
      const reached = new Set(r.reaches.filter((t) => this.type(`${where}: reaches`, t)));
      for (const m of r.runs ?? []) {
        const method = this.methods.get(m);
        if (!method) this.refuse(`${where}: there is no method ${m}`);
        else if (!reached.has(method.on.description.label)) this.refuse(`${where} runs ${m}, but does not reach ${method.on.description.label}`);
      }
      for (const [verb, list] of [['creates', r.creates], ['edits', r.edits]] as const) {
        for (const t of list ?? []) if (this.type(`${where}: ${verb}`, t) && !reached.has(t)) this.refuse(`${where} ${verb} ${t}, but does not reach it`);
      }
      // Access as it is written (platform spec 3.3): personal data, scope and what the role sees.
      if (r.readsNoPersonalData) {
        for (const t of reached) if (this.types.get(t)?.description.personalData) this.refuse(`${where} reads no personal data, but reaches ${t}, which holds it`);
      }
      if (r.scoped && ![...this.types.values()].some((t) => t.description.scopeRoot)) this.refuse(`${where} is scoped, but no type is a root of scope, so it would reach nothing`);
      const seen = new Set<string>();
      for (const [verb, refs] of [['sees', r.sees], ['has withheld', r.doesNotSee]] as const) {
        for (const x of refs ?? []) {
          const key = `${x.type}\u0000${x.property}`;
          if (seen.has(key)) this.refuse(`${where}: ${x.type}'s ${x.property} is named twice in what it sees and what is withheld`);
          seen.add(key);
          const type = this.type(`${where} ${verb}`, x.type);
          if (!type) continue;
          const property = type.properties.get(x.property);
          if (!property) this.refuse(`${where} ${verb} ${x.type}'s ${x.property}, but ${x.type} has no property ${x.property}`);
          else if (!reached.has(x.type)) this.refuse(`${where} ${verb} ${x.type}'s ${x.property}, but does not reach ${x.type}`);
          else if (verb === 'sees' && !property.sensitive) this.refuse(`${where} sees ${x.type}'s ${x.property}, which is not sensitive, so every role that reaches ${x.type} sees it`);
          else if (verb !== 'sees' && property.sensitive) this.refuse(`${where} has ${x.type}'s ${x.property} withheld, which is sensitive, so it is withheld unless seen`);
        }
      }
      this.roles.set(r.label, { description: r, iri: `${this.ns}${local}` });
    }

    const people = new Map<string, string>();
    for (const p of this.d.people) {
      this.claim('Person', p.name, personLocal(p.name), people);
      for (const r of p.roles) if (!this.d.roles.some((x) => x.label === r)) this.refuse(`Person ${p.name}: there is no role ${r}`);
    }
    for (const r of this.d.roles) if (!this.d.people.some((p) => p.roles.includes(r.label))) this.refuse(`Role ${r.label}: nobody holds it, so the world cannot be acted in as it`);

    this.readExamples();
  }

  /** Each type's place in scope: a root, or the relationships from it to one (platform spec 3.1, Scope). */
  private readScope() {
    types: for (const t of this.types.values()) {
      const td = t.description;
      const where = `Type ${td.label}`;
      if (!td.scopedBy) continue;
      if (td.scopeRoot) {
        this.refuse(`${where} is a root of scope and belongs to another along ${td.scopedBy.join(', ')}; it is one or the other`);
        continue;
      }
      let at: Type = t;
      const path: string[] = [];
      for (const label of td.scopedBy) {
        const r = this.relationships.get(label);
        if (!r) {
          this.refuse(`${where}: belongs to its scope root along ${label}, but there is no relationship ${label}`);
          continue types;
        }
        if (r.from !== at) {
          this.refuse(`${where}: belongs to its scope root along ${label}, which goes from ${r.from.description.label}, not ${at.description.label}`);
          continue types;
        }
        path.push(r.iri);
        at = r.to;
      }
      if (!at.description.scopeRoot) this.refuse(`${where}: belongs to its scope root along ${td.scopedBy.join(', ')}, which ends at ${at.description.label}, not a root of scope`);
      else t.scopePath = path;
    }
  }

  private readExamples() {
    const ids = new Map<string, string>();
    for (const e of this.d.examples ?? []) {
      const where = `Example ${e.identifier}`;
      const type = this.type(where, e.type);
      if (ids.has(e.identifier)) this.refuse(`${where} is given twice`);
      ids.set(e.identifier, e.type);
      if (!type) continue;
      if (IDENTIFIER.exec(e.identifier)?.[1] !== type.description.prefix) this.refuse(`${where}: a ${e.type}'s identifier starts with ${type.description.prefix}`);
      for (const [name, v] of Object.entries(e.properties ?? {})) {
        const p = type.properties.get(name);
        if (!p) {
          this.refuse(`${where}: type ${e.type} has no property ${name}`);
          continue;
        }
        const problem = literalProblem(p.kind, v);
        if (problem) this.refuse(`${where}: ${name} ${problem}`);
      }
      for (const [name, v] of Object.entries(e.states ?? {})) {
        const dim = type.dimensions.get(name);
        if (!dim) this.refuse(`${where}: type ${e.type} has no states ${name}`);
        else if (!dim.values.has(v)) this.refuse(`${where}: ${name} has no value ${v}`);
      }
      for (const [dimLabel, dim] of type.dimensions) {
        if (dim.description.classifies && !(e.states && dimLabel in e.states)) this.refuse(`${where}: ${dimLabel} classifies it, so it must be given`);
      }
    }
    // A person holding a scoped role is assigned to roots of scope, or acts on nothing (platform spec 3.1, People and examples).
    for (const p of this.d.people) {
      const scoped = p.roles.some((r) => this.d.roles.find((x) => x.label === r)?.scoped);
      if (scoped && !p.assignedTo?.length) this.refuse(`Person ${p.name}: holds a scoped role but is assigned nowhere, so the world cannot be acted in as them`);
      if (!scoped && p.assignedTo?.length) this.refuse(`Person ${p.name}: is assigned to ${p.assignedTo.join(', ')}, but holds no scoped role, so the assignment changes nothing`);
      for (const x of p.assignedTo ?? []) {
        const of = ids.get(x);
        if (!of) this.refuse(`Person ${p.name}: is assigned to ${x}, which is not an example`);
        else if (!this.types.get(of)?.description.scopeRoot) this.refuse(`Person ${p.name}: is assigned to ${x}, a ${of}, which is not a root of scope`);
      }
    }
    for (const e of this.d.examples ?? []) {
      const where = `Example ${e.identifier}`;
      for (const [name, v] of Object.entries(e.links ?? {})) {
        const r = this.relationships.get(name);
        if (!r) {
          this.refuse(`${where}: there is no relationship ${name}`);
          continue;
        }
        if (r.from.description.label !== e.type) this.refuse(`${where}: ${name} links a ${r.from.description.label}, not a ${e.type}`);
        const targets = Array.isArray(v) ? v : [v];
        if (r.description.one && targets.length > 1) this.refuse(`${where}: ${name} links to at most one`);
        for (const target of targets) {
          const of = ids.get(target);
          if (!of) this.refuse(`${where}: ${name} links to ${target}, which is not an example`);
          else if (of !== r.to.description.label) this.refuse(`${where}: ${name} links to a ${r.to.description.label}, and ${target} is a ${of}`);
        }
      }
    }
  }

  // ---------------------------------------------------------------- writing Turtle

  private ontology(): string {
    const w = this.d.world;
    const ontologyIri = `${BASE}${w.name}`;
    // Without named domains, the world is one domain under its own label, as it always compiled.
    const single = `${this.ns}_domain`;
    const domainOf = (label: string | undefined) => (label === undefined ? single : this.domains.get(label)!.iri);
    const out: string[] = [
      `# Compiled from the world description of ${JSON.stringify(w.label).slice(1, -1).replace(/[\r\n]/g, ' ')} (platform spec 3.1, From a description). Do not edit; compile again.`,
      '',
      `${ref(ontologyIri)} a ${ref(`${NS.owl}Ontology`)} ;`,
      `  ${ref(`${NS.dcterms}title`)} ${lit(w.label)} ;`,
      `  ${ref(`${NS.rdfs}comment`)} ${lit(w.purpose)} ;`,
      `  ${P('namespace')} ${typed(this.ns, 'anyURI')} ;`,
      `  ${P('stateNamespace')} ${typed(this.terms, 'anyURI')} ;`,
      `  ${ref(`${NS.sh}declare`)} ${ref(`${this.shapes}prefix`)} ;`,
      `  ${ref(`${NS.owl}versionInfo`)} ${lit('1.0.0')} .`,
      `${ref(`${this.shapes}prefix`)} a ${ref(`${NS.sh}PrefixDeclaration`)} ; ${ref(`${NS.sh}prefix`)} ${lit(WORLD_PREFIX)} ; ${ref(`${NS.sh}namespace`)} ${typed(this.ns, 'anyURI')} .`,
      '',
      ...(this.domains.size
        ? [...this.domains.values()].map((dm) => `${ref(dm.iri)} a ${P('Domain')} ; ${ref(`${NS.rdfs}label`)} ${lit(dm.description.label)} ; ${ref(`${NS.rdfs}comment`)} ${lit(dm.description.purpose)} .`)
        : [`${ref(single)} a ${P('Domain')} ; ${ref(`${NS.rdfs}label`)} ${lit(w.label)} .`]),
    ];
    const label = (text: string) => `${ref(`${NS.rdfs}label`)} ${lit(text)}`;
    const comment = (text: string) => `${ref(`${NS.rdfs}comment`)} ${lit(text)}`;
    const a = (...classes: string[]) => `a ${classes.join(', ')}`;

    // A title is shown wherever its object is, so it uses only what no role is kept from seeing (platform spec 2, Title).
    const withheld = new Set(this.d.roles.flatMap((r) => (r.doesNotSee ?? []).map((x) => this.types.get(x.type)?.properties.get(x.property)?.iri)));
    for (const t of this.types.values()) {
      const td = t.description;
      const firstText = [...t.properties.values()].find((p) => p.kind === 'text' && !p.sensitive && !withheld.has(p.iri));
      const access = [
        ...(td.personalData ? [`${P('holdsPersonalData')} true`] : []),
        ...(td.scopeRoot ? [`${P('scopeRoot')} true`] : []),
        ...(t.scopePath ? [`${P('scopePath')} ${t.scopePath.length === 1 ? ref(t.scopePath[0]) : `( ${t.scopePath.map(ref).join(' ')} )`}`] : []),
      ];
      out.push(
        '',
        `${ref(t.iri)} ${a(P('ObjectType'), ref(`${NS.rdfs}Class`))} ;`,
        `  ${label(td.label)} ; ${P('pluralLabel')} ${lit(td.plural)} ; ${comment(td.purpose)} ;`,
        `  ${P('inDomain')} ${ref(domainOf(td.domain))} ; ${P('identifierPrefix')} ${lit(td.prefix)}${firstText ? ` ;\n  ${P('titleTemplate')} ${lit(`{${WORLD_PREFIX}:${firstText.iri.slice(this.ns.length)}}`)}` : ''}${access.length ? ` ;\n  ${access.join(' ; ')}` : ''} .`,
      );
      for (const p of t.properties.values()) {
        const marks = [...(p.deadline ? [`${P('isDeadline')} true`] : []), ...(p.addsUp ? [`${P('addsUp')} true`] : []), ...(p.sensitive ? [`${P('sensitive')} true`] : []), ...(p.identifiesPerson ? [`${P('identifiesPerson')} true`] : [])];
        out.push(`${ref(p.iri)} a ${ref(`${NS.owl}DatatypeProperty`)} ; ${label(p.label)}${marks.map((x) => ` ; ${x}`).join('')} .`);
      }
      for (const [recordLabel, iri] of t.recorded) {
        out.push(`${ref(iri)} a ${ref(`${NS.owl}ObjectProperty`)} ; ${label(recordLabel)} ; ${comment(`The person who ${recordLabel.replace(/\s+by$/i, '')} it.`)} .`);
      }
      let order = 0;
      for (const [dimLabel, dim] of t.dimensions) {
        order++;
        out.push(
          `${ref(dim.iri)} ${a(P('StateDimension'), ref(`${NS.owl}ObjectProperty`))} ;`,
          `  ${label(dimLabel)} ; ${P('dimensionOf')} ${ref(t.iri)} ; ${P('valuesFrom')} ${ref(dim.scheme)} ; ${P('order')} ${order}${dim.description.classifies ? ` ; ${P('chosenOnCreate')} true` : ''} .`,
          `${ref(dim.scheme)} a ${ref(`${NS.skos}ConceptScheme`)} ; ${ref(`${NS.skos}prefLabel`)} ${lit(`${td.label} ${dimLabel.toLowerCase()}`)} .`,
        );
        for (const [valueLabel, v] of dim.values) {
          out.push(
            `${ref(v.iri)} a ${ref(`${NS.skos}Concept`)} ; ${ref(`${NS.skos}inScheme`)} ${ref(dim.scheme)} ; ${ref(`${NS.skos}prefLabel`)} ${lit(valueLabel)} ; ${P('order')} ${v.order}${v.exit ? ` ; ${P('exit')} true` : ''} .`,
          );
        }
      }
    }

    let order = 0;
    for (const r of this.relationships.values()) {
      order++;
      const rd = r.description;
      out.push(
        '',
        `${ref(r.iri)} ${a(P('Relationship'), ref(`${NS.owl}ObjectProperty`))} ;`,
        `  ${label(rd.label)} ; ${P('inverseLabel')} ${lit(rd.inverse)} ; ${P('order')} ${order}${rd.partOf ? ` ; ${P('partOf')} true` : ''} .`,
      );
    }

    // Each type's shape: its identifier, properties, states and the relationships it links along.
    for (const t of this.types.values()) {
      const shape = `${this.shapes}${t.local}`;
      const props: string[] = [];
      const property = (name: string, body: string[]) => {
        const iri = `${shape}-${name}`;
        props.push(ref(iri));
        out.push(`${ref(iri)} a ${ref(`${NS.sh}PropertyShape`)} ;\n  ${body.join(' ;\n  ')} .`);
      };
      out.push('');
      property('identifier', [`${ref(`${NS.sh}path`)} ${P('identifier')}`, `${ref(`${NS.sh}datatype`)} ${ref(`${NS.xsd}string`)}`, `${ref(`${NS.sh}maxCount`)} 1`]);
      for (const p of t.properties.values()) {
        property(p.iri.slice(this.ns.length), [
          `${ref(`${NS.sh}path`)} ${ref(p.iri)}`,
          `${ref(`${NS.sh}datatype`)} ${ref(`${NS.xsd}${KINDS[p.kind]}`)}`,
          `${ref(`${NS.sh}maxCount`)} 1`,
          `${ref(`${NS.sh}name`)} ${lit(p.label)}`,
        ]);
      }
      for (const [dimLabel, dim] of t.dimensions) {
        property(dim.iri.slice(this.ns.length), [
          `${ref(`${NS.sh}path`)} ${ref(dim.iri)}`,
          `${ref(`${NS.sh}in`)} ( ${[...dim.values.values()].map((v) => ref(v.iri)).join(' ')} )`,
          `${ref(`${NS.sh}maxCount`)} 1`,
          `${ref(`${NS.sh}name`)} ${lit(dimLabel)}`,
        ]);
      }
      for (const [recordLabel, iri] of t.recorded) {
        property(iri.slice(this.ns.length), [`${ref(`${NS.sh}path`)} ${ref(iri)}`, `${ref(`${NS.sh}nodeKind`)} ${ref(`${NS.sh}IRI`)}`, `${ref(`${NS.sh}maxCount`)} 1`, `${ref(`${NS.sh}name`)} ${lit(recordLabel)}`]);
      }
      for (const r of this.relationships.values()) {
        if (r.from !== t) continue;
        property(r.iri.slice(this.ns.length), [
          `${ref(`${NS.sh}path`)} ${ref(r.iri)}`,
          `${ref(`${NS.sh}class`)} ${ref(r.to.iri)}`,
          ...(r.description.one ? [`${ref(`${NS.sh}maxCount`)} 1`] : []),
          `${ref(`${NS.sh}name`)} ${lit(r.description.label)}`,
        ]);
      }
      out.push(`${ref(shape)} a ${ref(`${NS.sh}NodeShape`)} ; ${ref(`${NS.sh}targetClass`)} ${ref(t.iri)} ;\n  ${ref(`${NS.sh}property`)} ${props.join(', ')} .`);
    }

    for (const m of this.methods.values()) out.push('', ...this.method(m));

    for (const r of this.roles.values()) {
      const rd = r.description;
      const list = (labels: string[] | undefined, lookup: (l: string) => string | undefined) =>
        (labels ?? []).map(lookup).filter((x): x is string => Boolean(x)).map(ref).join(', ');
      const typeIri = (l: string) => this.types.get(l)?.iri;
      const worksIn = rd.worksIn?.length ? rd.worksIn.map(domainOf) : [single];
      const lines = [`${label(rd.label)}`, comment(rd.purpose), `${P('worksIn')} ${worksIn.map(ref).join(', ')}`];
      // The first domain named is the one it works in mainly (platform spec 3.3).
      if (rd.worksIn?.length) lines.push(`${P('mainlyIn')} ${ref(worksIn[0])}`);
      // A type in its domains that is part of a type in another is listed there for it (platform spec 3.1, Domains).
      const across = [...this.relationships.values()]
        .filter((rel) => rel.description.partOf && rel.from.description.domain !== rel.to.description.domain && rd.worksIn?.includes(rel.from.description.domain!))
        .map((rel) => rel.from.iri)
        // And a type listed in one of its domains though it belongs to another.
        .concat([...this.types.values()].filter((t) => t.description.alsoIn?.some((dm) => rd.worksIn?.includes(dm)) && !rd.worksIn?.includes(t.description.domain!)).map((t) => t.iri))
        .filter((iri, i, all) => all.indexOf(iri) === i)
        .sort();
      if (across.length) lines.push(`${P('worksAcross')} ${across.map(ref).join(', ')}`);
      const reaches = list(rd.reaches, typeIri);
      if (reaches) lines.push(`${P('mayAccess')} ${reaches}`);
      const runs = list(rd.runs, (l) => this.methods.get(l)?.iri);
      if (runs) lines.push(`${P('mayRun')} ${runs}`);
      const creates = list(rd.creates, typeIri);
      if (creates) lines.push(`${P('mayCreate')} ${creates}`);
      const edits = list(rd.edits, typeIri);
      if (edits) lines.push(`${P('mayEdit')} ${edits}`);
      const propertyIri = (x: PropertyReference) => this.types.get(x.type)?.properties.get(x.property)?.iri;
      const sees = (rd.sees ?? []).map(propertyIri).filter((x): x is string => Boolean(x));
      if (sees.length) lines.push(`${P('maySee')} ${sees.map(ref).join(', ')}`);
      const notSees = (rd.doesNotSee ?? []).map(propertyIri).filter((x): x is string => Boolean(x));
      if (notSees.length) lines.push(`${P('mayNotSee')} ${notSees.map(ref).join(', ')}`);
      if (rd.readsNoPersonalData) lines.push(`${P('readsNoPersonalData')} true`);
      if (rd.scoped) lines.push(`${P('scoped')} true`);
      out.push('', `${ref(r.iri)} a ${P('Role')} ;\n  ${lines.join(' ;\n  ')} .`);
    }
    return `${out.join('\n')}\n`;
  }

  /** A method: its inputs, its precondition on the states it needs and its effects on the states it moves. */
  private method(m: { description: MethodDescription; iri: string; on: Type }): string[] {
    const md = m.description;
    const out: string[] = [];
    const local = m.iri.slice(this.ns.length);
    const inputs = (md.inputs ?? []).map((x, i) => {
      const iri = `${this.ns}${local}-${camel(x.label)}`;
      out.push(`${ref(iri)} a ${P('Input')} ; ${P('inputName')} ${lit(camel(x.label))} ; ${ref(`${NS.rdfs}label`)} ${lit(x.label)} ; ${P('order')} ${i + 1} ;\n  ${P('datatype')} ${ref(`${NS.xsd}${KINDS[x.kind]}`)} ; ${P('perObject')} true .`);
      return iri;
    });
    // Who ran it is recorded once, with its first move (platform spec 3.1, Effect).
    const records = md.records === undefined ? undefined : m.on.recorded.get(md.records);
    const effects = md.moves.map((x, i) => {
      const iri = `${this.ns}${local}-effect${i + 1}`;
      const dim = m.on.dimensions.get(x.states)!;
      out.push(`${ref(iri)} a ${P('StateChange')} ; ${P('dimension')} ${ref(dim.iri)} ; ${P('value')} ${ref(dim.values.get(x.to)!.iri)}${i === 0 && records ? ` ; ${P('recordsActorAs')} ${ref(records)}` : ''} .`);
      return iri;
    });
    let precondition: string | undefined;
    if (md.needs?.length) {
      precondition = `${this.shapes}${local}-pre`;
      const parts = md.needs.map((n) => {
        const dim = m.on.dimensions.get(n.states)!;
        const iri = `${this.shapes}${local}-pre-${camel(n.states)}`;
        const values = n.values.map((v) => ref(dim.values.get(v)!.iri));
        const constraint = values.length === 1 ? `${ref(`${NS.sh}hasValue`)} ${values[0]}` : `${ref(`${NS.sh}in`)} ( ${values.join(' ')} )`;
        out.push(
          `${ref(iri)} a ${ref(`${NS.sh}PropertyShape`)} ; ${ref(`${NS.sh}path`)} ${ref(dim.iri)} ; ${constraint} ; ${ref(`${NS.sh}minCount`)} 1 ;\n  ${ref(`${NS.sh}message`)} ${lit(`${n.states} is not ${orList(n.values)}`)} .`,
        );
        return ref(iri);
      });
      out.push(`${ref(precondition)} a ${ref(`${NS.sh}NodeShape`)} ; ${ref(`${NS.rdfs}label`)} ${lit(`Precondition of ${md.label}`)} ; ${ref(`${NS.sh}property`)} ${parts.join(', ')} .`);
    }
    const lines = [`${ref(`${NS.rdfs}label`)} ${lit(md.label)}`, `${ref(`${NS.rdfs}comment`)} ${lit(md.purpose)}`, `${P('appliesTo')} ${ref(m.on.iri)}`];
    if (inputs.length) lines.push(`${P('input')} ${inputs.map(ref).join(', ')}`);
    if (precondition) lines.push(`${P('precondition')} ${ref(precondition)}`);
    lines.push(`${P('effect')} ${effects.map(ref).join(', ')}`);
    if (md.signature !== undefined) lines.push(`${P('requiresSignature')} true`, `${P('signatureMeaning')} ${lit(md.signature)}`);
    const notBy = (md.notBy ?? []).map((x) => m.on.recorded.get(x)).filter((x): x is string => Boolean(x));
    if (notBy.length) lines.push(`${P('notBy')} ${notBy.map(ref).join(', ')}`);
    // A task moves its object's work on, so it is a main action (platform spec 5.1, To do).
    lines.push(`${P(this.isTask(m) ? 'mainAction' : 'onDemand')} true`);
    out.push(`${ref(m.iri)} a ${P('Method')} ;\n  ${lines.join(' ;\n  ')} .`);
    return out;
  }

  /** A task moves a lifecycle forward along its main path from every value it needs (platform spec 3.1, The form). */
  private isTask(m: { description: MethodDescription; on: Type }): boolean {
    return m.description.moves.some((x) => {
      const dim = m.on.dimensions.get(x.states)!;
      const to = dim.values.get(x.to)!;
      const need = m.description.needs?.find((n) => n.states === x.states);
      if (!need || to.exit) return false;
      return need.values.every((v) => {
        const from = dim.values.get(v)!;
        return !from.exit && from.order < to.order;
      });
    });
  }

  private seed(): string {
    const out: string[] = [`# The example people and objects of ${JSON.stringify(this.d.world.label).slice(1, -1).replace(/[\r\n]/g, ' ')}, compiled from its world description. Fictional.`];
    const d = (local: string) => ref(`${NS.d}${local}`);
    let holding = 0;
    let assignment = 0;
    for (const p of this.d.people) {
      out.push('', `${d(personLocal(p.name))} a ${P('Person')} ; ${ref(`${NS.rdfs}label`)} ${lit(p.name)} .`);
      if (p.assignedTo?.length) {
        assignment++;
        out.push(
          `${d(`Assignment-${assignment}`)} a ${P('Assignment')} ; ${P('identifier')} ${lit(`Assignment-${assignment}`)} ; ${P('assignee')} ${d(personLocal(p.name))} ;`,
          `  ${P('inScope')} ${p.assignedTo.map((x) => d(x)).join(', ')} ; ${P('assignedFrom')} ${typed('2000-01-01', 'date')} .`,
        );
      }
      for (const r of p.roles) {
        holding++;
        out.push(
          `${d(`Holding-${holding}`)} a ${P('Holding')} ; ${P('identifier')} ${lit(`Holding-${holding}`)} ; ${P('holder')} ${d(personLocal(p.name))} ; ${P('holds')} ${ref(this.roles.get(r)!.iri)} ;`,
          `  ${P('heldFrom')} ${typed('2000-01-01', 'date')} ; ${P('grantReason')} ${lit('An example person in the world description')} ; ${P('holdingStatus')} ${P('HoldingStatus-granted')} .`,
        );
      }
    }
    for (const e of this.d.examples ?? []) {
      const type = this.types.get(e.type)!;
      const lines = [`${P('identifier')} ${lit(e.identifier)}`];
      for (const [name, v] of Object.entries(e.properties ?? {})) {
        const p = type.properties.get(name)!;
        lines.push(`${ref(p.iri)} ${literal(p.kind, v)}`);
      }
      for (const [dimLabel, dim] of type.dimensions) {
        const value = e.states?.[dimLabel] ?? dim.description.values[0].label;
        lines.push(`${ref(dim.iri)} ${ref(dim.values.get(value)!.iri)}`);
      }
      for (const [name, v] of Object.entries(e.links ?? {})) {
        const r = this.relationships.get(name)!;
        lines.push(`${ref(r.iri)} ${(Array.isArray(v) ? v : [v]).map((x) => d(x)).join(', ')}`);
      }
      out.push('', `${d(e.identifier)} a ${ref(type.iri)} ;\n  ${lines.join(' ;\n  ')} .`);
    }
    return `${out.join('\n')}\n`;
  }
}

/** A person's local name in the data namespace, such as person-ava-lindqvist. */
function personLocal(name: string): string {
  return `person-${name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')}`;
}

const orList = (values: string[]) => (values.length === 1 ? values[0] : `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`);

/** What is wrong with a value for a property of a kind, if anything. */
function literalProblem(kind: PropertyKind, v: string | number): string | undefined {
  const s = String(v).trim();
  if (kind === 'number') return /^-?\d+(\.\d+)?$/.test(s) ? undefined : 'is not a number';
  if (kind === 'whole number') return /^-?\d+$/.test(s) ? undefined : 'is not a whole number';
  if (kind === 'date') return DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? undefined : 'is not a date, such as 2026-03-01';
  return s ? undefined : 'is empty';
}

/** A checked value as a typed literal. */
function literal(kind: PropertyKind, v: string | number): string {
  const s = String(v).trim();
  return kind === 'text' ? lit(s) : typed(s, KINDS[kind]);
}
