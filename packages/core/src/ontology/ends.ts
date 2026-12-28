import type * as oxigraph from 'oxigraph';
import { ask, select } from './ontology';

/**
 * One end of a relationship, as seen from an object of a type (platform spec 3.1 and 5.1, Within an object): the
 * relationship read from this side, whether the objects at the other end are contained here, contain this object, or are
 * only related, and whether this end holds at most one object.
 */
export interface RelationshipEndDescription {
  relationship: string;
  /** The relationship's label going out, its inverse label coming in: a study "enrolls" patients. */
  label: string;
  direction: 'out' | 'in';
  kind: 'contains' | 'partOf' | 'related';
  /** True when this end holds at most one object. */
  one: boolean;
  /** The type at the other end. */
  type: string;
  typeLabel: string;
  pluralLabel: string;
}

export function typeLabels(store: oxigraph.Store, type: string): { typeLabel: string; pluralLabel: string } {
  const row = select(store, `SELECT ?label ?plural WHERE { <${type}> rdfs:label ?label . OPTIONAL { <${type}> p:pluralLabel ?plural } }`)[0];
  return { typeLabel: row?.label ?? type, pluralLabel: row?.plural ?? row?.label ?? type };
}

/**
 * Every relationship end a type has in the ontology, in both directions, to an object type: contained objects first, then
 * in the ontology's order. A person reached by a relationship is no end; they read as a detail, by name.
 */
export function relationshipEnds(store: oxigraph.Store, type: string): RelationshipEndDescription[] {
  const target = (ps: string, cls: string) => `{ ${ps} sh:class ${cls} } UNION { ${ps} sh:or/rdf:rest*/rdf:first/sh:class ${cls} }`;
  type EndRow = { rel: string; label: string; order: string; partOf?: string; hasPart?: string; max?: string; other: string; direction: 'out' | 'in' };
  const rows: EndRow[] = [
    ...select(store, `SELECT ?rel ?label ?order ?partOf ?hasPart ?max ?other WHERE {
        ?shape (sh:targetClass|p:describes) <${type}> ; sh:property ?ps . ?ps sh:path ?rel . ?rel a p:Relationship ; rdfs:label ?label ; p:order ?order .
        OPTIONAL { ?rel p:partOf ?partOf } OPTIONAL { ?rel p:hasPart ?hasPart } OPTIONAL { ?ps sh:maxCount ?max }
        ${target('?ps', '?other')} }`).map((r) => ({ ...r, direction: 'out' }) as EndRow),
    ...select(store, `SELECT ?rel ?label ?order ?partOf ?hasPart ?other WHERE {
        ?shape (sh:targetClass|p:describes) ?other ; sh:property ?ps . ?ps sh:path ?rel . ?rel a p:Relationship ; p:inverseLabel ?label ; p:order ?order .
        OPTIONAL { ?rel p:partOf ?partOf } OPTIONAL { ?rel p:hasPart ?hasPart }
        ${target('?ps', `<${type}>`)} }`).map((r) => ({ ...r, direction: 'in' }) as EndRow),
  ];
  const kindOf = (r: EndRow): RelationshipEndDescription['kind'] => {
    const subjectIsPart = r.partOf === 'true';
    const objectIsPart = r.hasPart === 'true';
    if (r.direction === 'out') return subjectIsPart ? 'partOf' : objectIsPart ? 'contains' : 'related';
    return subjectIsPart ? 'contains' : objectIsPart ? 'partOf' : 'related';
  };
  const rank = { contains: 0, partOf: 1, related: 2 };
  return rows
    .filter((r) => ask(store, `ASK { <${r.other}> a p:ObjectType }`))
    .map((r) => {
      const other = typeLabels(store, r.other);
      return { relationship: r.rel, label: r.label, direction: r.direction, kind: kindOf(r), one: r.direction === 'out' && r.max === '1', type: r.other, ...other, order: Number(r.order) };
    })
    .sort((a, b) => rank[a.kind] - rank[b.kind] || a.order - b.order || (a.direction === b.direction ? 0 : a.direction === 'out' ? -1 : 1) || a.typeLabel.localeCompare(b.typeLabel))
    .map(({ order: _order, ...end }) => end);
}
