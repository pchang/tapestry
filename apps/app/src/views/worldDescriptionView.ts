import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import type { Joins, Rename } from '@pablo/core/ontology/combine';
import type { WorldDescription } from '@pablo/core/ontology/describe';

/**
 * A proposed world description, read in the person's terms (design system spec 5.1, Talk it through): a section for each
 * of the world, its areas of work, the things, how they relate, the changes and their rules, who does what, the people and
 * the examples; each part with the person's sentence it came from, where they said it word for word.
 */

const text = (label: string, component?: 'p' | 'small' | 'blockquote'): ViewNode => ({ component: 'Content', props: component ? { label, component } : { label } });

/** A list in words: "a", "a and b", "a, b and c". */
export const inWords = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

const spaced = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Reads a world description for review, or undefined when the text is not one, so it is shown as written. */
export function parseWorldDescription(value: string): WorldDescription | undefined {
  try {
    const parsed = JSON.parse(value) as WorldDescription;
    return parsed && typeof parsed === 'object' && parsed.world && Array.isArray(parsed.types) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The sections of a world description, each a Title and a description list; `said` is what the person answered, or
 * 'kept' for a draft whose sources the gateway kept only where it found them (platform spec 3.3, Each part cites where
 * it came from), so each is shown, a page citation as it is.
 */
export function worldDescriptionSections(d: WorldDescription, said: string[] | 'kept'): ViewNode[][] {
  const answers = said === 'kept' ? [] : said.map(spaced);
  // A source shows only where the person said it word for word, as a value's quotes are kept (platform spec 3.3, Asking).
  const quote = (source?: string): ViewNode[] => {
    const s = source && spaced(source);
    return s && (said === 'kept' || answers.some((a) => a.includes(s))) ? [text(`“${s}”`, 'blockquote')] : [];
  };
  const group = (term: string, lines: (string | undefined)[], source?: string): ViewNode => ({
    component: 'DescriptionListGroup',
    children: [
      { component: 'DescriptionListTerm', props: { label: term } },
      // The part's lines read together, closer than the parts.
      { component: 'DescriptionListDescription', children: [...lines.filter((l): l is string => Boolean(l)).map((l) => text(l)), ...quote(source)] },
    ],
  });
  // Each section a stack item of its own, so the sections stand apart.
  const section = (title: string, groups: ViewNode[]): ViewNode[][] =>
    groups.length ? [[{ component: 'Title', props: { label: title, headingLevel: 'h3', size: 'md' } }, { component: 'DescriptionList', props: { isCompact: true, isHorizontal: true, termWidth: '20ch' }, children: groups }]] : [];
  const lower = (s: string) => s.toLowerCase();
  const typeNamed = (label: string) => d.types.find((t) => t.label === label);
  const plural = (label: string) => lower(typeNamed(label)?.plural ?? label);
  const roots = d.types.filter((t) => t.scopeRoot).map((t) => t.label);
  const detail = (p: { label: string; kind: string; deadline?: boolean; addsUp?: boolean; sensitive?: boolean; identifiesPerson?: boolean }) =>
    `${p.label} (${[p.kind, ...(p.deadline ? ['a deadline'] : []), ...(p.addsUp ? ['adds up'] : []), ...(p.identifiesPerson ? ['names the person'] : []), ...(p.sensitive ? ['seen only by some roles'] : [])].join(', ')})`;
  // How a thing belongs to the one its people work within: each relationship it follows, said in turn.
  const belongs = (from: string, along: string[]) => {
    let at = from;
    const steps = along.map((label) => {
      const to = (d.relationships ?? []).find((r) => r.label === label && r.from === at)?.to;
      at = to ?? at;
      return to ? `${label} a ${lower(to)}` : label;
    });
    return `It belongs where its people work as it is ${steps.join(', which is ')}.`;
  };
  const refs = (xs: { type: string; property: string }[]) => inWords(xs.map((x) => `a ${lower(x.type)}'s ${x.property}`));

  const things = d.types.map((t) => {
    const lifecycles = (t.states ?? []).filter((s) => !s.classifies);
    const kinds = (t.states ?? []).filter((s) => s.classifies);
    return group(
      t.label,
      [
        t.purpose,
        t.domain ? `In ${t.domain}.` : undefined,
        t.personalData ? 'It holds details about a person.' : undefined,
        t.properties?.length ? `Its details: ${inWords(t.properties.map(detail))}.` : undefined,
        t.scopeRoot ? `People in some roles work only within the ${lower(t.plural)} they are assigned to.` : undefined,
        t.scopedBy?.length ? belongs(t.label, t.scopedBy) : undefined,
        ...lifecycles.map((s) => {
          const onward = s.values.filter((v) => !v.exit).map((v) => v.label);
          const exits = s.values.filter((v) => v.exit).map((v) => v.label);
          return `${s.label}: ${onward.join(', then ')}${exits.length ? `; it can end early as ${inWords(exits)}` : ''}.`;
        }),
        ...kinds.map((s) => `${s.label}, chosen when one is made: ${inWords(s.values.map((v) => v.label))}.`),
      ],
      t.source,
    );
  });

  const relationships = (d.relationships ?? []).map((r) => {
    const from = typeNamed(r.from);
    const each = `Each ${lower(r.from)} is ${r.label} ${r.one ? 'one' : 'any number of'} ${lower(r.one ? r.to : (typeNamed(r.to)?.plural ?? r.to))}${r.partOf ? ', and is part of it' : ''}.`;
    return group(`${r.from} ${r.label} ${r.to}`, [each, `Seen from a ${lower(r.to)}: ${r.inverse ?? lower(from?.plural ?? r.from)}.`], r.source);
  });

  const methods = (d.methods ?? []).map((m) =>
    group(
      m.label,
      [
        m.purpose,
        `On a ${lower(m.on)}${m.needs?.length ? `, when ${inWords(m.needs.map((n) => `${n.states} is ${n.values.join(' or ')}`))}` : ''}: ${inWords(m.moves.map((mv) => `${mv.states} becomes ${mv.to}`))}.`,
        m.inputs?.length ? `It asks for ${inWords(m.inputs.map((i) => lower(i.label)))}.` : undefined,
        m.signature ? `It is signed, meaning: ${m.signature}` : undefined,
        m.records ? `It records who made it, as ${m.records}.` : undefined,
        m.notBy?.length ? `The person recorded as ${inWords(m.notBy)} may not make it.` : undefined,
      ],
      m.source,
    ),
  );

  const roles = d.roles.map((r) =>
    group(
      r.label,
      [
        r.purpose,
        r.worksIn?.length ? `Works in ${inWords(r.worksIn)}, mainly ${r.worksIn[0]}.` : undefined,
        `Sees ${inWords(r.reaches.map((t) => typeNamed(t)?.plural ?? t))}.`,
        r.runs?.length ? `Can ${inWords(r.runs.map(lower))}.` : undefined,
        r.creates?.length ? `Makes new ${inWords(r.creates.map((t) => lower(typeNamed(t)?.plural ?? t)))}.` : undefined,
        r.edits?.length ? `Edits ${inWords(r.edits.map((t) => lower(typeNamed(t)?.plural ?? t)))}.` : undefined,
        r.scoped ? `Works only within the ${roots.length ? inWords(roots.map(plural)) : 'places'} its people are assigned to.` : undefined,
        r.readsNoPersonalData ? 'Sees no details about a person.' : undefined,
        r.sees?.length ? `Also sees ${refs(r.sees)}, which only some roles see.` : undefined,
        r.doesNotSee?.length ? `Does not see ${refs(r.doesNotSee)}.` : undefined,
      ],
      r.source,
    ),
  );

  const examples = d.examples?.length
    ? [group('Examples', [`${d.examples.length} ${d.examples.length === 1 ? 'example' : 'examples'} to try it with: ${inWords(d.examples.map((e) => e.identifier))}.`])]
    : [];

  return [
    ...section('The world', [group(d.world.label, [d.world.purpose], d.world.source)]),
    ...section('Areas of work', (d.domains ?? []).map((a) => group(a.label, [a.purpose], a.source))),
    ...section('The things', things),
    ...section('How they relate', relationships),
    ...section('The changes and their rules', methods),
    ...section('Who does what', roles),
    ...section('The people', d.people.map((p) => group(p.name, [inWords(p.roles), p.assignedTo?.length ? `Assigned to ${inWords(p.assignedTo)}.` : undefined]))),
    ...section('To try it with', examples),
  ];
}

/** Proposed joins as the joining skill gives them: the joined world's name, label and purpose, and its joins. */
export interface ProposedJoins {
  world: WorldDescription['world'];
  joins: Joins;
}

/** Reads proposed joins for review, or undefined when the text is not joins, so it is shown as written. */
export function parseJoins(value: string): ProposedJoins | undefined {
  try {
    const parsed = JSON.parse(value) as ProposedJoins;
    return parsed && typeof parsed === 'object' && parsed.world && parsed.joins && typeof parsed.joins === 'object' && !Array.isArray(parsed.joins) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The sections of proposed joins (design system spec 5.1, Talk it through): the world, the things that are one, the
 * names changed, then what crosses areas read as a world description's parts are, and who works across them.
 */
export function joinsSections(p: ProposedJoins, said: string[] | 'kept'): ViewNode[][] {
  const j = p.joins;
  const answers = said === 'kept' ? [] : said.map(spaced);
  const quote = (source?: string): ViewNode[] => {
    const s = source && spaced(source);
    return s && (said === 'kept' || answers.some((a) => a.includes(s))) ? [text(`“${s}”`, 'blockquote')] : [];
  };
  const group = (term: string, lines: (string | undefined)[], source?: string): ViewNode => ({
    component: 'DescriptionListGroup',
    children: [
      { component: 'DescriptionListTerm', props: { label: term } },
      { component: 'DescriptionListDescription', children: [...lines.filter((l): l is string => Boolean(l)).map((l) => text(l)), ...quote(source)] },
    ],
  });
  const section = (title: string, groups: ViewNode[]): ViewNode[][] =>
    groups.length ? [[{ component: 'Title', props: { label: title, headingLevel: 'h3', size: 'md' } }, { component: 'DescriptionList', props: { isCompact: true, isHorizontal: true, termWidth: '20ch' }, children: groups }]] : [];
  const kinds: Record<Rename['kind'], string> = { type: 'thing', property: 'detail', states: 'stages', relationship: 'link', method: 'change', role: 'role' };

  const same = (j.same ?? []).map((s) =>
    group(s.first.type, [`The ${s.first.type} of ${s.first.domain} and the ${s.second.type} of ${s.second.domain} are one thing, called ${s.first.type}.`], s.source),
  );
  const renames = (j.renames ?? []).map((r) => group(r.to, [`The ${kinds[r.kind]} ${r.label}${r.type ? ` on ${r.type}` : ''} of ${r.domain} is called ${r.to} here.`], r.source));
  const widens = (j.widens ?? []).map((w) =>
    group(
      w.role,
      [
        w.worksIn?.length ? `Also works in ${inWords(w.worksIn)}.` : undefined,
        w.reaches?.length ? `Also sees ${inWords(w.reaches)}.` : undefined,
        w.runs?.length ? `Also can ${inWords(w.runs.map((m) => m.toLowerCase()))}.` : undefined,
        w.creates?.length ? `Also makes new ${inWords(w.creates.map((t) => t.toLowerCase()))}.` : undefined,
        w.edits?.length ? `Also edits ${inWords(w.edits.map((t) => t.toLowerCase()))}.` : undefined,
        w.sees?.length ? `Also sees ${inWords(w.sees.map((x) => `a ${x.type.toLowerCase()}'s ${x.property}`))}, which only some roles see.` : undefined,
      ],
      w.source,
    ),
  );
  // What crosses the areas reads as a world description's parts; the world itself is said once, above.
  const [, ...crossing] = worldDescriptionSections(
    { world: p.world, types: [], relationships: j.relationships, methods: j.methods, roles: j.roles ?? [], people: j.people ?? [], examples: j.examples },
    said,
  );
  return [
    ...section('The world', [group(p.world.label, [p.world.purpose], p.world.source)]),
    ...section('One thing in both', same),
    ...section('Called differently here', renames),
    ...crossing,
    ...section('Working across areas', widens),
  ];
}
