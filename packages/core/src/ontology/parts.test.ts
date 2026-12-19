import { describe, expect, it } from 'vitest';
import { citedPage, citedWords, findPart, keepSources, partsOf } from './parts';
import { claimsDescription } from '../test/claimsDescription';

// The parts of a proposed description (platform spec 3.3, Asking: each part cites where it came from, and assumptions are
// marked by part).

describe('parts of a description', () => {
  it('names each part of a world description, in the order they are read, and whether it cites anything', () => {
    const parts = partsOf(claimsDescription());
    expect(parts.map((p) => p.key)).toEqual([
      'world',
      'type:Policy',
      'type:Claim',
      'relationship:Claim made under Policy',
      'method:Claim: Assess claim',
      'method:Claim: Settle claim',
      'method:Claim: Deny claim',
      'method:Claim: Reopen claim',
      'role:Adjuster',
      'role:Claims manager',
      'person:Ava Lindqvist',
      'person:Tomás Reyes',
      'example:POL-1',
      'example:CLM-1',
      'example:CLM-2',
    ]);
    // Policy cites through its holder's source; the world only by its own.
    expect(parts.filter((p) => p.cited).map((p) => p.key)).toEqual(['type:Policy']);
    expect(parts[0]).toEqual({ key: 'world', kind: 'world', label: 'Claims', cited: false });
    expect(partsOf('not a description')).toEqual([]);
  });

  it('names the parts of proposed joins: the world, things the same, renames, widened roles and what crosses', () => {
    const parts = partsOf({
      world: { name: 'claims-operation', label: 'Claims operation', purpose: 'p', source: 'We join claims and fraud.' },
      joins: {
        same: [{ first: { domain: 'Claims', type: 'Claim' }, second: { domain: 'Fraud', type: 'Claim' }, source: 'One claim.' }],
        renames: [{ domain: 'Fraud', kind: 'type', label: 'Case', to: 'Fraud case' }],
        widens: [{ role: 'Adjuster', worksIn: ['Fraud'] }],
        relationships: [{ label: 'referral of', from: 'Referral', to: 'Claim' }],
      },
    });
    expect(parts.map((p) => [p.key, p.label, p.cited])).toEqual([
      ['world', 'Claims operation', true],
      ['same:Claims/Claim = Fraud/Claim', 'Claim, one thing in Claims and Fraud', true],
      ['rename:Fraud/type/Case', 'Case, called Fraud case here', false],
      ['widening:Adjuster', 'Adjuster, working across areas', false],
      ['relationship:Referral referral of Claim', 'Referral referral of Claim', false],
    ]);
  });

  it('keeps only the sources a test keeps, wherever they are, and drops empty ones', () => {
    const value = { a: { source: 'kept' }, b: [{ source: 'dropped', label: 'x' }, { source: '  ' }], source: 'kept too' };
    expect(keepSources(value, (s) => s.startsWith('kept'))).toEqual({ a: { source: 'kept' }, b: [{ label: 'x' }, {}], source: 'kept too' });
    expect(value.b[0].source).toBe('dropped');
  });

  it('compares words with single spaces and straight quotes, and reads a page citation', () => {
    expect(citedWords('  the  adjuster’s\n“finding” ')).toBe('the adjuster\'s "finding"');
    expect(citedPage('Page 12: the words')).toBe(12);
    expect(citedPage('p. 3 the words')).toBe(3);
    expect(citedPage('The words on page 3')).toBeUndefined();
  });

  it('finds the part a model names by key, by kind and label, or by a relationship’s own name', () => {
    const parts = partsOf(claimsDescription());
    expect(findPart(parts, { name: 'type:Claim' })?.key).toBe('type:Claim');
    expect(findPart(parts, { kind: 'example', name: 'clm-1' })?.key).toBe('example:CLM-1');
    expect(findPart(parts, { kind: 'method', name: 'Settle claim' })?.key).toBe('method:Claim: Settle claim');
    expect(findPart(parts, { kind: 'relationship', name: 'made under' })?.key).toBe('relationship:Claim made under Policy');
    expect(findPart(parts, { kind: 'role', name: 'Underwriter' })).toBeUndefined();
  });
});
