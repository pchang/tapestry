import type * as oxigraph from 'oxigraph';
import type { Joins, JoinedWorldDescription, Widening } from './combine';
import type {
  MethodDescription,
  PersonDescription,
  PropertyKind,
  RelationshipDescription,
  RoleDescription,
  TypeDescription,
  WorldDescription,
} from './describe';
import { accessibleTypes } from './access';
import { ask, NS, select } from './ontology';

/**
 * Restating a world as joined domain descriptions (Studio domain spec 5, The proof). A world written by hand is read
 * through the platform vocabulary and said again in the description form: one domain description for each of its
 * domains, each complete alone, and joins for what crosses them. What the form cannot hold is never approximated
 * silently: each such part is left out and named as a gap, so the restatement is also the record of what the form
 * should grow to hold. Domain-free: it reads only the platform's own terms.
 */

export interface Restatement {
  joined: JoinedWorldDescription;
  /** Every part of the world the form cannot hold, each naming the part and why. */
  gaps: string[];
}

export interface RestateOptions {
  /** The joined world's name in addresses, its label and its purpose. */
  world: WorldDescription['world'];
}

const KIND: Record<string, PropertyKind> = {
  [`${NS.xsd}string`]: 'text',
  [`${NS.xsd}anyURI`]: 'text',
  [`${NS.xsd}decimal`]: 'number',
  [`${NS.xsd}double`]: 'number',
  [`${NS.xsd}float`]: 'number',
  [`${NS.xsd}integer`]: 'whole number',
  [`${NS.xsd}nonNegativeInteger`]: 'whole number',
  [`${NS.xsd}positiveInteger`]: 'whole number',
  [`${NS.xsd}date`]: 'date',
};

const local = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
const uniq = <T>(xs: T[]) => xs.filter((x, i) => xs.indexOf(x) === i);
const byOrder = (a: { order?: string }, b: { order?: string }) => Number(a.order ?? 0) - Number(b.order ?? 0);

/** Restates the world held in the store, its ontology and seed, as joined domain descriptions and the gaps. */
export function restateWorld(store: oxigraph.Store, options: RestateOptions): Restatement {
  const q = (query: string) => select(store, query);
  const gaps: string[] = [];
  const gap = (text: string) => {
    if (!gaps.includes(text)) gaps.push(text);
  };

  // The world's own domains: those its types are in, not the platform's.
  const domains = q(`SELECT DISTINCT ?d ?label ?comment WHERE { ?t a p:ObjectType ; p:inDomain ?d . ?d rdfs:label ?label OPTIONAL { ?d rdfs:comment ?comment } }`)
    .filter((r) => !r.d.startsWith(NS.p))
    .sort((a, b) => a.label.localeCompare(b.label));
  const domainLabel = new Map(domains.map((d) => [d.d, d.label]));

  // Types: the world's own, in its domains. The platform's own types placed in a domain are the platform's, not the form's.
  const typeRows = q(`SELECT ?t ?label ?plural ?comment ?d WHERE { ?t a p:ObjectType ; rdfs:label ?label ; p:pluralLabel ?plural ; p:inDomain ?d OPTIONAL { ?t rdfs:comment ?comment } }`)
    .filter((r) => domainLabel.has(r.d));
  for (const r of typeRows.filter((x) => x.t.startsWith(NS.p))) gap(`Type ${r.label}: the platform's own type, placed in ${domainLabel.get(r.d)}; the form describes only a world's own types`);
  const types = typeRows.filter((r) => !r.t.startsWith(NS.p));
  const typeOf = new Map(types.map((t) => [t.t, t]));
  const typeDomain = (iri: string) => typeOf.get(iri)?.d;

  const prefixes = new Map<string, string>();
  for (const t of types) {
    // The prefix its objects' identifiers take, or the letters of its label.
    const seen = q(`SELECT ?id WHERE { ?o a <${t.t}> ; p:identifier ?id } LIMIT 50`).map((r) => /^([A-Z]{2,5})-/.exec(r.id)?.[1]).filter(Boolean) as string[];
    const counted = [...new Set(seen)].sort((a, b) => seen.filter((x) => x === b).length - seen.filter((x) => x === a).length || a.localeCompare(b));
    let prefix = counted[0] ?? t.label.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3).padEnd(2, 'X');
    // Two types may not share one: the second takes its label's letters, then more of them.
    for (let n = 3; [...prefixes.values()].includes(prefix) && n <= 5; n++) prefix = t.label.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, n);
    prefixes.set(t.t, prefix);
  }

  const described: Map<string, TypeDescription> = new Map();
  const dimLabel = new Map<string, { type: string; label: string; values: Map<string, string> }>();
  for (const t of types) {
    const td: TypeDescription = { label: t.label, plural: t.plural, purpose: t.comment ?? t.label, prefix: prefixes.get(t.t)! };
    // Its states.
    const dims = q(`SELECT ?dim ?label ?scheme ?order ?chosen WHERE { ?dim a p:StateDimension ; p:dimensionOf <${t.t}> ; rdfs:label ?label ; p:valuesFrom ?scheme
        OPTIONAL { ?dim p:order ?order } OPTIONAL { ?dim p:chosenOnCreate ?chosen } }`).sort(byOrder);
    for (const dim of dims) {
      const values = q(`SELECT ?v ?label ?order ?exit WHERE { ?v skos:inScheme <${dim.scheme}> ; skos:prefLabel ?label OPTIONAL { ?v p:order ?order } OPTIONAL { ?v p:exit ?exit } }`).sort(byOrder);
      if (values.length < 2) {
        gap(`${t.label}: ${dim.label} has fewer than two values`);
        continue;
      }
      const classifies = dim.chosen === 'true';
      if (classifies && values.some((v) => v.exit === 'true')) gap(`${t.label}: ${dim.label} classifies and has exits; its exits are not restated`);
      (td.states ??= []).push({
        label: dim.label,
        values: values.map((v) => ({ label: v.label, ...(v.exit === 'true' && !classifies ? { exit: true } : {}) })),
        ...(classifies ? { classifies: true } : {}),
      });
      dimLabel.set(dim.dim, { type: t.t, label: dim.label, values: new Map(values.map((v) => [v.v, v.label])) });
    }
    // Its properties, from its shape: those with a kind the form holds.
    const props = q(`SELECT DISTINCT ?path ?dt ?name ?label ?deadline ?sensitive WHERE {
        ?shape (sh:targetClass|p:describes) <${t.t}> ; sh:property ?ps . ?ps sh:path ?path ; sh:datatype ?dt
        OPTIONAL { ?ps sh:name ?name } OPTIONAL { ?path rdfs:label ?label } OPTIONAL { ?path p:isDeadline ?deadline } OPTIONAL { ?path p:sensitive ?sensitive } }`)
      .filter((p) => p.path !== `${NS.p}identifier`)
      .sort((a, b) => a.path.localeCompare(b.path));
    const seenProps = new Set<string>();
    for (const p of props) {
      const label = p.label ?? p.name ?? local(p.path);
      if (seenProps.has(label)) continue;
      seenProps.add(label);
      const kind = KIND[p.dt] ?? (p.dt === `${NS.xsd}dateTime` ? 'date' : undefined);
      if (!kind) {
        gap(`${t.label}: property ${label} is ${local(p.dt)}, which the form has no kind for`);
        continue;
      }
      if (p.dt === `${NS.xsd}dateTime`) gap(`${t.label}: property ${label} is a date and time; the form holds the date only`);
      if (p.sensitive === 'true') gap(`${t.label}: property ${label} is sensitive, which the form cannot mark`);
      (td.properties ??= []).push({ label, kind, ...(p.deadline === 'true' && kind === 'date' ? { deadline: true } : {}) });
    }
    if (ask(store, `ASK { <${t.t}> p:holdsPersonalData true }`))
      gap(`${t.label}: holds personal data, which the form cannot mark`);
    described.set(t.t, td);
  }

  // Relationships, from each type's shape to another of the world's types.
  const relRows = q(`SELECT DISTINCT ?from ?rel ?to ?label ?inverse ?order ?partOf ?hasPart ?max WHERE {
      ?shape (sh:targetClass|p:describes) ?from ; sh:property ?ps . ?ps sh:path ?rel ; sh:class ?to . ?rel a p:Relationship ; rdfs:label ?label
      OPTIONAL { ?rel p:inverseLabel ?inverse } OPTIONAL { ?rel p:order ?order } OPTIONAL { ?rel p:partOf ?partOf } OPTIONAL { ?rel p:hasPart ?hasPart } OPTIONAL { ?ps sh:maxCount ?max } }`)
    .sort((a, b) => byOrder(a, b) || a.label.localeCompare(b.label) || a.from.localeCompare(b.from));
  const relationships: { r: RelationshipDescription; domains: string[] }[] = [];
  const relLabels = new Set<string>();
  for (const r of relRows) {
    if (!typeOf.has(r.from) && !typeOf.has(r.to)) continue;
    if (!typeOf.has(r.from) || !typeOf.has(r.to)) {
      gap(`Relationship ${r.label}: from ${typeOf.get(r.from)?.label ?? local(r.from)} to ${typeOf.get(r.to)?.label ?? local(r.to)}, a type the form does not describe`);
      continue;
    }
    let desc: RelationshipDescription;
    if (r.hasPart === 'true') {
      // A whole that has parts is said from the part's side: the part is part of the whole.
      desc = { label: r.inverse ?? `${r.label} of`, inverse: r.label, from: typeOf.get(r.to)!.label, to: typeOf.get(r.from)!.label, one: true, partOf: true };
    } else {
      desc = { label: r.label, inverse: r.inverse ?? `${r.label} by`, from: typeOf.get(r.from)!.label, to: typeOf.get(r.to)!.label, ...(r.max === '1' ? { one: true } : {}), ...(r.partOf === 'true' ? { partOf: true } : {}) };
    }
    if (relLabels.has(desc.label)) {
      gap(`Relationship ${desc.label}: also from ${desc.from} to ${desc.to}; the form names each relationship once, between two types`);
      continue;
    }
    relLabels.add(desc.label);
    relationships.push({ r: desc, domains: uniq([typeDomain(r.from)!, typeDomain(r.to)!]) });
  }

  // Methods: on one of the world's types, moving its states, with inputs of kinds the form holds.
  const methodRows = q(`SELECT ?m ?label ?comment ?on WHERE { ?m a p:Method ; rdfs:label ?label ; p:appliesTo ?on OPTIONAL { ?m rdfs:comment ?comment } }`)
    .filter((m) => typeOf.has(m.on))
    .sort((a, b) => a.label.localeCompare(b.label));
  const methods: { m: MethodDescription; iri: string; domain: string; crosses: boolean }[] = [];
  const methodLabels = new Set<string>();
  for (const row of methodRows) {
    const where = `Method ${row.label}`;
    const on = typeOf.get(row.on)!;
    if (methodLabels.has(row.label)) {
      gap(`${where}: also on ${on.label}; the form names each method once`);
      continue;
    }
    const md: MethodDescription = { label: row.label, purpose: row.comment ?? row.label, on: on.label, moves: [] };
    let crosses = false;
    for (const x of q(`SELECT ?x ?kind ?dim ?value ?fromInput ?created WHERE { <${row.m}> p:effect ?x . ?x a ?kind OPTIONAL { ?x p:dimension ?dim } OPTIONAL { ?x p:value ?value } OPTIONAL { ?x p:valueFromInput ?fromInput } OPTIONAL { ?x p:createsType ?created } }`)
      .filter((x) => x.kind.startsWith(NS.p))
      .sort((a, b) => a.x.localeCompare(b.x))) {
      const dim = x.dim ? dimLabel.get(x.dim) : undefined;
      if (local(x.kind) === 'StateChange' && dim && dim.type === row.on && x.value && dim.values.has(x.value)) {
        if (!md.moves.some((mv) => mv.states === dim.label)) md.moves.push({ states: dim.label, to: dim.values.get(x.value)! });
      } else if (local(x.kind) === 'Creation') {
        const made = x.created ? typeOf.get(x.created) : undefined;
        if (made && made.d !== on.d) crosses = true;
        gap(`${where}: creates ${made?.label ?? 'an object'}, which the form's methods cannot do; they only move states`);
      } else if (local(x.kind) === 'StateChange' && x.fromInput) {
        gap(`${where}: sets ${dim?.label ?? local(x.dim)} to a value its person chooses, which the form cannot hold; a method in the form moves to one value`);
      } else if (local(x.kind) === 'StateChange') {
        gap(`${where}: moves ${dim ? `${dim.label} of ${typeOf.get(dim.type)?.label}` : local(x.dim ?? '')}, a type it does not run on, which the form cannot hold`);
      } else {
        gap(`${where}: has an effect of kind ${local(x.kind)}, which the form cannot hold`);
      }
    }
    if (!md.moves.length) {
      gap(`${where}: moves no state of ${on.label}, and a method in the form must; not restated`);
      continue;
    }
    for (const i of q(`SELECT ?i ?label ?dt ?order WHERE { <${row.m}> p:input ?i . ?i rdfs:label ?label OPTIONAL { ?i p:datatype ?dt } OPTIONAL { ?i p:order ?order } }`).sort(byOrder)) {
      const kind = i.dt ? (KIND[i.dt] ?? (i.dt === `${NS.xsd}dateTime` ? 'date' : undefined)) : undefined;
      if (!kind) gap(`${where}: input ${i.label} is not a text, number or date, which the form's inputs are`);
      else (md.inputs ??= []).push({ label: i.label, kind });
    }
    // Its preconditions: those on its type's states; any other condition is a rule the form cannot hold.
    for (const pre of q(`SELECT ?pre WHERE { <${row.m}> p:precondition ?pre }`)) {
      const parts = q(`SELECT ?pp ?path ?has WHERE { <${pre.pre}> sh:property ?pp . ?pp sh:path ?path OPTIONAL { ?pp sh:hasValue ?has } }`);
      if (q(`SELECT ?s WHERE { <${pre.pre}> (sh:sparql|sh:not|sh:or|sh:and|sh:xone) ?s }`).length) gap(`${where}: needs a rule beyond its states, which the form cannot hold`);
      for (const part of parts) {
        const dim = dimLabel.get(part.path);
        if (!dim || dim.type !== row.on) {
          gap(`${where}: needs something of ${local(part.path)}, beyond its own states, which the form cannot hold`);
          continue;
        }
        const values = part.has ? [part.has] : q(`SELECT ?v WHERE { <${part.pp}> sh:in/rdf:rest*/rdf:first ?v }`).map((v) => v.v);
        const labels = values.map((v) => dim.values.get(v)).filter((v): v is string => Boolean(v));
        if (!labels.length) gap(`${where}: needs ${dim.label} in a way the form cannot hold`);
        else if (!md.needs?.some((n) => n.states === dim.label)) (md.needs ??= []).push({ states: dim.label, values: labels });
      }
    }
    // A method that needs a value it then moves to, alone, changes nothing in the form.
    md.moves = md.moves.filter((mv) => {
      const need = md.needs?.find((n) => n.states === mv.states);
      const still = !(need && need.values.length === 1 && need.values[0] === mv.to);
      if (!still) gap(`${where}: moves ${mv.states} to ${mv.to}, which it needs already; that move is not restated`);
      return still;
    });
    if (!md.moves.length) continue;
    for (const [flag, what] of [['requiresSignature', 'is signed'], ['runsInBackground', 'runs in the background'], ['producesDraft', 'drafts']] as const) {
      if (q(`SELECT ?x WHERE { <${row.m}> p:${flag} ?x }`).length) gap(`${where}: ${what}, which the form cannot hold; restated as a plain method`);
    }
    methodLabels.add(md.label);
    methods.push({ m: md, iri: row.m, domain: on.d, crosses });
  }
  const methodByIri = new Map(methods.map((m) => [m.iri, m]));

  // Roles: each in the first of its domains, widened by the joins into the others.
  const roleRows = q(`SELECT ?r ?label ?comment ?mainly WHERE { ?r a p:Role ; rdfs:label ?label OPTIONAL { ?r rdfs:comment ?comment } OPTIONAL { ?r p:mainlyIn ?mainly } FILTER NOT EXISTS { ?r p:variantOf ?any } }`)
    .sort((a, b) => a.label.localeCompare(b.label));
  const roles: { role: RoleDescription; home: string; widening?: Widening; iri: string }[] = [];
  for (const row of roleRows) {
    const worksIn = q(`SELECT ?d WHERE { <${row.r}> p:worksIn ?d }`).map((x) => x.d);
    const own = worksIn.filter((d) => domainLabel.has(d));
    if (!own.length) continue;
    for (const d of worksIn.filter((x) => !domainLabel.has(x))) gap(`Role ${row.label}: also works in the platform's ${local(d)}, which the form does not describe`);
    const home = row.mainly && own.includes(row.mainly) ? row.mainly : own[0];
    const listed = (p: string) => q(`SELECT ?t WHERE { <${row.r}> p:${p} ?t }`).map((x) => x.t).filter((t) => typeOf.has(t));
    // What it reaches, its shorthands expanded as the gateway expands them, in the world's own types.
    const reachIris = uniq([...[...accessibleTypes(store, row.r)].filter((t) => typeOf.has(t)).sort(), ...listed('mayCreate'), ...listed('mayEdit')]);
    const runs = q(`SELECT ?m WHERE { <${row.r}> p:mayRun ?m }`).map((x) => methodByIri.get(x.m)).filter((m): m is (typeof methods)[number] => Boolean(m));
    for (const m of runs) {
      const on = types.find((t) => t.label === m.m.on)!.t;
      if (!reachIris.includes(on)) reachIris.push(on);
    }
    const inHome = (t: string) => typeDomain(t) === home;
    const role: RoleDescription = {
      label: row.label,
      purpose: row.comment ?? row.label,
      reaches: reachIris.filter(inHome).map((t) => typeOf.get(t)!.label),
      ...(runs.filter((m) => m.domain === home).length ? { runs: runs.filter((m) => m.domain === home).map((m) => m.m.label) } : {}),
      ...(listed('mayCreate').filter(inHome).length ? { creates: listed('mayCreate').filter(inHome).map((t) => typeOf.get(t)!.label) } : {}),
      ...(listed('mayEdit').filter(inHome).length ? { edits: listed('mayEdit').filter(inHome).map((t) => typeOf.get(t)!.label) } : {}),
    };
    if (!role.reaches.length) {
      gap(`Role ${row.label}: reaches none of ${domainLabel.get(home)}'s types the form describes; not restated`);
      continue;
    }
    const away = (t: string) => !inHome(t);
    const widening: Widening = {
      role: row.label,
      worksIn: own.filter((d) => d !== home).map((d) => domainLabel.get(d)!),
      reaches: reachIris.filter(away).map((t) => typeOf.get(t)!.label),
      runs: runs.filter((m) => m.domain !== home).map((m) => m.m.label),
      creates: listed('mayCreate').filter(away).map((t) => typeOf.get(t)!.label),
      edits: listed('mayEdit').filter(away).map((t) => typeOf.get(t)!.label),
    };
    const widens = Object.entries(widening).some(([k, v]) => k !== 'role' && (v as string[]).length);
    roles.push({ role, home, iri: row.r, ...(widens ? { widening: Object.fromEntries(Object.entries(widening).filter(([k, v]) => k === 'role' || (v as string[]).length)) as unknown as Widening } : {}) });
  }
  if (q(`SELECT ?v WHERE { ?v a p:Role ; p:variantOf ?r }`).length) gap('Variants of roles: the form describes roles only');
  for (const p of ['maySee', 'scoped', 'scopePath']) if (q(`SELECT ?r WHERE { ?r a p:Role ; p:${p} ?x } LIMIT 1`).length) gap(`Roles' ${p}: access finer than a role's types, which the form cannot hold`);

  // People: those holding the restated roles, by their holdings or directly.
  const people = new Map<string, { name: string; roles: Set<string> }>();
  for (const h of q(`SELECT ?name ?role WHERE { { ?h a p:Holding ; p:holder ?person ; p:holds ?role } UNION { ?person p:hasRole ?role } ?person rdfs:label ?name }`)) {
    const r = roles.find((x) => x.iri === h.role);
    if (!r) continue;
    const p = people.get(h.name) ?? { name: h.name, roles: new Set<string>() };
    p.roles.add(r.role.label);
    people.set(h.name, p);
  }

  // One domain description for each domain, and joins for what crosses them.
  const uses: WorldDescription[] = domains.map((d) => {
    const inD = (t: string) => typeDomain(t) === d.d;
    const roleHere = roles.filter((r) => r.home === d.d);
    const labels = new Set(roleHere.map((r) => r.role.label));
    const here: PersonDescription[] = [...people.values()]
      .map((p) => ({ name: p.name, roles: [...p.roles].filter((r) => labels.has(r)).sort() }))
      .filter((p) => p.roles.length)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const r of roleHere) if (!here.some((p) => p.roles.includes(r.role.label))) {
      gap(`Role ${r.role.label}: nobody in the seed holds it; a stand-in person is named for it`);
      here.push({ name: `${r.role.label} stand-in`, roles: [r.role.label] });
    }
    const name = d.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      world: { name, label: d.label, purpose: d.comment ?? d.label },
      types: types.filter((t) => inD(t.t)).map((t) => described.get(t.t)!),
      ...(relationships.some((r) => r.domains.length === 1 && r.domains[0] === d.d) ? { relationships: relationships.filter((r) => r.domains.length === 1 && r.domains[0] === d.d).map((r) => r.r) } : {}),
      ...(methods.some((m) => m.domain === d.d && !m.crosses) ? { methods: methods.filter((m) => m.domain === d.d && !m.crosses).map((m) => m.m) } : {}),
      roles: roleHere.map((r) => r.role),
      people: here,
    };
  });
  // A role in its own domain may not run a method that the joins hold: the joins' widening runs it.
  for (const r of roles) {
    const held = (r.role.runs ?? []).filter((l) => methods.find((m) => m.m.label === l)?.crosses);
    if (held.length) {
      r.role.runs = r.role.runs!.filter((l) => !held.includes(l));
      if (!r.role.runs.length) delete r.role.runs;
      r.widening = { ...(r.widening ?? { role: r.role.label }), runs: uniq([...(r.widening?.runs ?? []), ...held]) };
    }
  }
  const joins: Joins = {
    ...(relationships.some((r) => r.domains.length > 1) ? { relationships: relationships.filter((r) => r.domains.length > 1).map((r) => r.r) } : {}),
    ...(methods.some((m) => m.crosses) ? { methods: methods.filter((m) => m.crosses).map((m) => m.m) } : {}),
    ...(roles.some((r) => r.widening) ? { widens: roles.filter((r) => r.widening).map((r) => r.widening!) } : {}),
  };
  gap('Examples: the seed\'s objects are not restated; the proof compares structure');
  for (const [kind, what] of [
    ['Metric', 'metrics'],
    ['Measure', 'measures'],
    ['BusinessRule', 'business rules'],
    ['Skill', 'skills'],
    ['Comparison', 'comparisons'],
    ['Agent', 'agents'],
  ] as const) {
    const n = q(`SELECT (COUNT(?x) AS ?n) WHERE { ?x a p:${kind} }`)[0]?.n ?? '0';
    if (n !== '0') gap(`${n} ${what}: the form cannot hold them`);
  }
  return { joined: { world: options.world, uses, joins }, gaps };
}

/** One part of a world compared: how many the original has, and those of its parts the restated world does not hold. */
export interface PartComparison {
  part: string;
  original: number;
  held: number;
  missing: string[];
}

const PARTS = ['Types', 'Properties', 'State values', 'Relationships', 'Methods', "Roles' reach"] as const;

/**
 * A world's parts, each by the words a person reads, so that a world and its restatement compare: its types; each type's
 * properties; each state value; each relationship between two types, said from the part's side when one is part of
 * the other; each method on its type; and each type each role reaches. Only the world's own types count.
 */
export function worldParts(store: oxigraph.Store): Record<(typeof PARTS)[number], Set<string>> {
  const q = (query: string) => select(store, query);
  const types = new Map(
    q(`SELECT ?t ?label ?d WHERE { ?t a p:ObjectType ; rdfs:label ?label ; p:inDomain ?d }`)
      .filter((r) => !r.t.startsWith(NS.p) && !r.d.startsWith(NS.p))
      .map((r) => [r.t, r.label]),
  );
  const parts = Object.fromEntries(PARTS.map((p) => [p, new Set<string>()])) as Record<(typeof PARTS)[number], Set<string>>;
  for (const [t, label] of types) {
    parts.Types.add(label);
    for (const p of q(`SELECT ?label ?name ?path WHERE { ?shape (sh:targetClass|p:describes) <${t}> ; sh:property ?ps . ?ps sh:path ?path ; sh:datatype ?dt
        OPTIONAL { ?ps sh:name ?name } OPTIONAL { ?path rdfs:label ?label } }`).filter((r) => r.path !== `${NS.p}identifier`))
      parts.Properties.add(`${label}: ${p.label ?? p.name ?? local(p.path)}`);
    for (const v of q(`SELECT ?dim ?value WHERE { ?d a p:StateDimension ; p:dimensionOf <${t}> ; rdfs:label ?dim ; p:valuesFrom ?s . ?c skos:inScheme ?s ; skos:prefLabel ?value }`))
      parts['State values'].add(`${label}: ${v.dim}: ${v.value}`);
  }
  for (const r of q(`SELECT DISTINCT ?from ?to ?label ?inverse ?hasPart WHERE { ?shape (sh:targetClass|p:describes) ?from ; sh:property ?ps . ?ps sh:path ?rel ; sh:class ?to .
      ?rel a p:Relationship ; rdfs:label ?label OPTIONAL { ?rel p:inverseLabel ?inverse } OPTIONAL { ?rel p:hasPart ?hasPart } }`)) {
    if (!types.has(r.from) || !types.has(r.to)) continue;
    parts.Relationships.add(r.hasPart === 'true' ? `${types.get(r.to)} ${r.inverse ?? `${r.label} of`} ${types.get(r.from)}` : `${types.get(r.from)} ${r.label} ${types.get(r.to)}`);
  }
  for (const m of q(`SELECT ?label ?on WHERE { ?m a p:Method ; rdfs:label ?label ; p:appliesTo ?on }`)) if (types.has(m.on)) parts.Methods.add(`${m.label} on ${types.get(m.on)}`);
  for (const r of q(`SELECT ?r ?label WHERE { ?r a p:Role ; rdfs:label ?label FILTER NOT EXISTS { ?r p:variantOf ?any } }`))
    for (const t of accessibleTypes(store, r.r)) if (types.has(t)) parts["Roles' reach"].add(`${r.label}: ${types.get(t)}`);
  return parts;
}

/** The original world compared with its restatement compiled, part by part: what the restatement holds and what it does not. */
export function compareWorlds(original: oxigraph.Store, restated: oxigraph.Store): PartComparison[] {
  const before = worldParts(original);
  const after = worldParts(restated);
  return PARTS.map((part) => {
    const missing = [...before[part]].filter((x) => !after[part].has(x)).sort();
    return { part, original: before[part].size, held: before[part].size - missing.length, missing };
  });
}

/** The comparison and the gaps as a page a person reads, recorded beside the restated world (Studio domain spec 5, The proof). */
export function comparisonReport(label: string, comparison: PartComparison[], gaps: string[]): string {
  const lines = [
    `# ${label}: the comparison`,
    '',
    'The hand-written world compared with its restatement in the description form, combined and compiled, part by part. Written by the restatement test; do not edit by hand.',
    '',
    '| Part | In the original | Held | Not held |',
    '|---|---:|---:|---:|',
    ...comparison.map((c) => `| ${c.part} | ${c.original} | ${c.held} | ${c.missing.length} |`),
    '',
  ];
  for (const c of comparison.filter((x) => x.missing.length)) lines.push(`## ${c.part} not held`, '', ...c.missing.map((m) => `- ${m}`), '');
  lines.push('## What the form cannot hold', '', 'Each part of the original the description form has no place for, and so left out of the restatement.', '', ...gaps.map((g) => `- ${g}`), '');
  return lines.join('\n');
}
