import { describe, expect, it } from 'vitest';
import { NS } from '@tapestry/core/ontology/ontology';
import { routeHref, setWorld, toAddress } from './routing';

// Addresses of type and metric lists (platform spec 5.1): the served world's types by name (platform spec 3.1, Namespace), and the platform's own
// structure (platform spec 3.7) with its namespace's prefix.
describe('routes', () => {
  setWorld({ namespace: NS.ls });

  it('keeps the domain types’ addresses and prefixes the rest', () => {
    expect(routeHref({ name: 'type', type: `${NS.ls}StudyScenario` })).toBe('#/type/StudyScenario');
    expect(routeHref({ name: 'type', type: `${NS.p}ChangeSet` })).toBe('#/type/p:ChangeSet');
    expect(toAddress(`${NS.skos}ConceptScheme`)).toBe('skos:ConceptScheme');
    expect(routeHref({ name: 'metric', metric: `${NS.ls}Metric-ChangeSetsApplied` })).toBe('#/metric/Metric-ChangeSetsApplied');
  });

  it('reads a short name in whichever world is served', () => {
    const other = 'https://example.org/another-world#';
    setWorld({ namespace: other });
    expect(routeHref({ name: 'type', type: `${other}Claim` })).toBe('#/type/Claim');
    expect(toAddress(`${NS.ls}StudyScenario`)).toBe('ls:StudyScenario');
    setWorld({ namespace: NS.ls });
  });
});
