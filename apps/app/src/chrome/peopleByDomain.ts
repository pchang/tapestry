import { NS } from '@tapestry/core/ontology/ontology';
import type { Person } from '../data/client';

/** The roles a person holds, named together, such as "Clinical Scientist and Medical Writer" (platform spec 3.3, Many hats). */
export function rolesLabel(person: Pick<Person, 'roles'>): string {
  const labels = person.roles.map((r) => r.label);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : (labels[0] ?? '');
}

/**
 * The people to act as, grouped by the work domain each person's first role is mainly in (design system spec 4.1, Profile):
 * domains in alphabetical order, the platform's own last, then the people who hold no role today, and people by name
 * within each, each with every role they hold.
 */
export function peopleByDomain(people: Person[]): { domain: string; label: string; entries: { person: string; name: string; rolesLabel: string }[] }[] {
  const groups = new Map<string, { domain: string; label: string; entries: { person: string; name: string; rolesLabel: string }[] }>();
  for (const p of people) {
    const first = p.roles[0];
    const domain = first?.domain ?? '';
    const group = groups.get(domain) ?? { domain, label: first?.domainLabel ?? 'No role yet', entries: [] };
    group.entries.push({ person: p.person, name: p.name, rolesLabel: rolesLabel(p) });
    groups.set(domain, group);
  }
  const platformOwn = (d: string) => (d.startsWith(NS.p) ? 1 : d ? 0 : 2);
  return [...groups.values()]
    .sort((a, b) => platformOwn(a.domain) - platformOwn(b.domain) || a.label.localeCompare(b.label))
    .map((g) => ({ ...g, entries: g.entries.sort((a, b) => a.name.localeCompare(b.name)) }));
}
