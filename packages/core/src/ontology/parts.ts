/**
 * The parts of a proposed description (platform spec 3.3, Asking: each part cites where it came from, and assumptions are
 * marked by part). Browser-safe and deterministic: the gateway and the page name a part the same way.
 *
 * A part is the world, a type, a relationship, a method, a role, a person or an example; in joins, also a thing declared
 * the same, a rename or a widened role. A part cites something when it, or any detail of it, has a source.
 */

export type PartKind = 'world' | 'type' | 'relationship' | 'method' | 'role' | 'person' | 'example' | 'same' | 'rename' | 'widening';

export interface DescribedPart {
  /** Stable within one value, such as "type:Referral" or "method:Referral: Investigate referral". */
  key: string;
  kind: PartKind;
  /** How the person reads it, such as "Referral" or "Referral concerns Claim". */
  label: string;
  /** True when it, or any detail of it, has a source. */
  cited: boolean;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** True when the value, or anything inside it, has a non-empty source. */
function cites(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(cites);
  if (!isObj(value)) return false;
  return Object.entries(value).some(([k, v]) => (k === 'source' ? typeof v === 'string' && Boolean(v.trim()) : cites(v)));
}

/** The parts of a world or domain description, or of proposed joins ({ world, joins }), in the order they are read. */
export function partsOf(value: unknown): DescribedPart[] {
  if (!isObj(value)) return [];
  const parts: DescribedPart[] = [];
  const add = (kind: PartKind, key: string, label: string, of: unknown) => parts.push({ key: `${kind}:${key}`, kind, label, cited: cites(of) });
  // The world cites only by its own source: its parts are read apart.
  if (isObj(value.world)) parts.push({ key: 'world', kind: 'world', label: str(value.world.label) || 'The world', cited: Boolean(str(value.world.source).trim()) });
  const body = isObj(value.joins) ? value.joins : value;
  if (body !== value) {
    for (const s of list(body.same)) {
      const first = isObj(s.first) ? s.first : {};
      const second = isObj(s.second) ? s.second : {};
      add('same', `${str(first.domain)}/${str(first.type)} = ${str(second.domain)}/${str(second.type)}`, `${str(first.type)}, one thing in ${str(first.domain)} and ${str(second.domain)}`, s);
    }
    for (const r of list(body.renames)) add('rename', `${str(r.domain)}/${str(r.kind)}/${str(r.label)}`, `${str(r.label)}, called ${str(r.to)} here`, r);
    for (const w of list(body.widens)) add('widening', str(w.role), `${str(w.role)}, working across areas`, w);
  }
  for (const t of list(body.types)) add('type', str(t.label), str(t.label), t);
  for (const r of list(body.relationships)) add('relationship', `${str(r.from)} ${str(r.label)} ${str(r.to)}`, `${str(r.from)} ${str(r.label)} ${str(r.to)}`, r);
  for (const m of list(body.methods)) add('method', `${str(m.on)}: ${str(m.label)}`, str(m.label), m);
  for (const r of list(body.roles)) add('role', str(r.label), str(r.label), r);
  for (const p of list(body.people)) add('person', str(p.name), str(p.name), p);
  for (const e of list(body.examples)) add('example', str(e.identifier), `Example ${str(e.identifier)}`, e);
  return parts;
}

/** A copy of the value with every source the test does not keep removed, wherever it is. */
export function keepSources<T>(value: T, kept: (source: string) => boolean): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!isObj(v)) return v;
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === 'source' && typeof x === 'string') {
        if (x.trim() && kept(x)) out[k] = x;
      } else out[k] = walk(x);
    }
    return out;
  };
  return walk(value) as T;
}

/** Words as compared when finding a citation: single spaces, straight quotes, no surrounding space. */
export const citedWords = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

/** A citation of a PDF, "Page N" then its words: the page, or undefined when it does not start so. */
export function citedPage(source: string): number | undefined {
  const m = /^\s*(?:page|p\.)\s*(\d{1,4})\b/i.exec(source);
  return m ? Number(m[1]) : undefined;
}

/**
 * Finds the part a model names in an assumption: by its key, or by its kind and label as the person reads it, or by its
 * own name alone, such as a relationship's "concerns". Undefined when none matches.
 */
export function findPart(parts: DescribedPart[], named: { kind?: string; name: string }): DescribedPart | undefined {
  const norm = (s: string) => citedWords(s).toLowerCase();
  const name = norm(named.name);
  const byKey = parts.find((p) => norm(p.key) === name);
  if (byKey) return byKey;
  const ofKind = named.kind ? parts.filter((p) => p.kind === named.kind) : parts;
  return (
    ofKind.find((p) => norm(p.label) === name) ??
    ofKind.find((p) => norm(p.key.slice(p.kind.length + 1)) === name) ??
    ofKind.find((p) => p.kind === 'relationship' && norm(p.label).split(' ').length > 2 && norm(p.label).includes(` ${name} `))
  );
}
