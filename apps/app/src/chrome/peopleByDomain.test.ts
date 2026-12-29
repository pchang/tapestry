// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { peopleByDomain, rolesLabel } from './peopleByDomain';

vi.setConfig({ testTimeout: 30_000 });

// Profile's list of people (design system spec 4.1): grouped by the work domain each person's first role is mainly in (platform spec 3.3).
describe('the people to act as', () => {
  it('are grouped by domain, alphabetically, with the platform’s own Access and Structure last, then those who hold no role, and by name within each', () => {
    const people = withSeed().people();
    const groups = peopleByDomain(people);
    expect(groups.map((g) => g.label)).toEqual(['Clinical Development', 'Safety and Regulatory', 'Scientific Innovation', 'Access', 'Structure', 'No role yet']);
    const of = (label: string) => groups.find((g) => g.label === label)!.entries.map((e) => `${e.name}, ${e.rolesLabel}`);
    expect(of('Clinical Development')).toContain('Marcus Bell, Clinical Operations Lead');
    expect(of('Structure')).toEqual(['Noor Rahman, Structure Steward']);
    expect(of('No role yet')).toEqual(['Hana Ito, ']);
    expect(of('Access')).toEqual(['Amara Osei, Access Steward', 'Kai Nakamura, Access Steward']);
    for (const g of groups) expect(g.entries.map((e) => e.name)).toEqual([...g.entries.map((e) => e.name)].sort((a, b) => a.localeCompare(b)));
    // Everyone is listed once, with every role they hold, a variant by its own name (platform spec 3.3, Many hats).
    const entries = groups.flatMap((g) => g.entries);
    expect(entries).toHaveLength(people.length);
    expect(entries.map((e) => `${e.name}, ${e.rolesLabel}`)).toEqual(
      expect.arrayContaining(['Rosa Ferreira, Clinical Scientist and Medical Writer', 'Dev Raman, Drug Safety Physician who does not unblind']),
    );
  });

  it('name a person’s roles together', () => {
    const r = (...labels: string[]) => rolesLabel({ roles: labels.map((label) => ({ role: label, label })) });
    expect([r('A'), r('A', 'B'), r('A', 'B', 'C')]).toEqual(['A', 'A and B', 'A, B and C']);
  });
});
