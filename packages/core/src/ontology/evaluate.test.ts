import { describe, expect, it } from 'vitest';
import { claimsDescription } from '../test/claimsDescription';
import type { WorldDescription } from './describe';
import { alternativesProblems, score, scoreNothing } from './evaluate';

// Scoring a proposal against a reference (spec/domain-studio.md, 5. The Evaluation Set).
const reference = claimsDescription();

describe('scoring a proposed world against its reference', () => {
  it('finds everything in the reference itself', () => {
    const s = score(reference, reference);
    expect(s.types).toEqual({ found: ['Policy', 'Claim'], missed: [], invented: [], recall: 1, precision: 1 });
    expect(s.relationships.found).toEqual(['Claim made under Policy']);
    expect(s.stateValues.found).toEqual([
      'Policy: active', 'Policy: lapsed',
      'Claim: open', 'Claim: assessed', 'Claim: settled', 'Claim: closed', 'Claim: denied', 'Claim: property', 'Claim: auto',
    ]);
    expect(s.methods.recall).toBe(1);
  });

  it('matches by label, plural or alternative, ignoring case and spacing, and each reference part at most once', () => {
    const proposal: WorldDescription = {
      ...reference,
      types: [
        { ...reference.types[0], label: 'insurance  policy', plural: 'Policies' },
        { ...reference.types[1], label: 'Request', plural: 'Requests', states: [{ label: 'Stage', values: [{ label: 'Open' }, { label: 'reviewed' }, { label: 'paid' }] }] },
        { label: 'Adjuster', plural: 'Adjusters', purpose: 'A person.', prefix: 'ADJ' },
      ],
      relationships: [
        { label: 'covers', inverse: 'covered by', from: 'insurance  policy', to: 'Request' },
        { label: 'handled by', inverse: 'handles', from: 'Request', to: 'Adjuster' },
      ],
      methods: [
        { label: 'review', purpose: 'Reviews.', on: 'Request', moves: [{ states: 'Stage', to: 'reviewed' }] },
        { label: 'Settle claim', purpose: 'Pays.', on: 'Request', moves: [{ states: 'Stage', to: 'paid' }] },
        { label: 'Settle claim', purpose: 'Pays again.', on: 'Request', moves: [{ states: 'Stage', to: 'paid' }] },
      ],
    };
    const s = score(reference, proposal, {
      types: { Claim: ['request'] },
      stateValues: { 'Claim: assessed': ['reviewed'], 'Claim: settled': ['paid'] },
      methods: { 'Claim: Assess claim': ['Review'] },
    });
    // The policy matches by its plural; the claim by an alternative.
    expect(s.types).toMatchObject({ found: ['Policy', 'Claim'], missed: [], invented: ['Adjuster'], recall: 1, precision: 0.667 });
    // A relationship's own name is not scored, and its direction does not matter.
    expect(s.relationships).toMatchObject({ found: ['Claim made under Policy'], missed: [], invented: ['Request handled by Adjuster'] });
    expect(s.stateValues.found).toEqual(['Policy: active', 'Policy: lapsed', 'Claim: open', 'Claim: assessed', 'Claim: settled']);
    expect(s.stateValues.missed).toEqual(['Claim: closed', 'Claim: denied', 'Claim: property', 'Claim: auto']);
    expect(s.stateValues.invented).toEqual([]);
    // The second "Settle claim" is invented: each reference method is matched once.
    expect(s.methods).toMatchObject({ found: ['Claim: Assess claim', 'Claim: Settle claim'], missed: ['Claim: Deny claim', 'Claim: Reopen claim'], invented: ['Request: Settle claim'], recall: 0.5, precision: 0.667 });
  });

  it('does not match a state value or method on a type it did not match', () => {
    const proposal: WorldDescription = {
      ...reference,
      types: [{ ...reference.types[1], label: 'Case', plural: 'Cases' }],
      relationships: [],
      methods: reference.methods!.map((m) => ({ ...m, on: 'Case' })),
    };
    const s = score(reference, proposal);
    expect(s.types).toMatchObject({ found: [], missed: ['Policy', 'Claim'], invented: ['Case'], recall: 0, precision: 0 });
    expect(s.stateValues.found).toEqual([]);
    expect(s.methods.found).toEqual([]);
    expect(s.methods.invented).toHaveLength(4);
  });

  it('scores a run with no proposal as everything missed', () => {
    const s = scoreNothing(reference);
    expect(s.types).toEqual({ found: [], missed: ['Policy', 'Claim'], invented: [], recall: 0, precision: 1 });
    expect(s.methods.missed).toHaveLength(4);
  });
});

describe('alternatives', () => {
  it('name only parts the reference has', () => {
    expect(alternativesProblems(reference, { types: { Claim: ['Case'] }, stateValues: { 'Claim: open': ['new'] }, methods: { 'Claim: Assess claim': ['Review'] } })).toEqual([]);
    expect(alternativesProblems(reference, { types: { Payment: ['x'] }, stateValues: { 'Claim: reopened': ['x'] }, methods: { 'Policy: Assess claim': ['x'] } })).toEqual([
      'Alternatives: the reference has no type Payment',
      'Alternatives: the reference has no state value Claim: reopened',
      'Alternatives: the reference has no method Policy: Assess claim',
    ]);
    expect(alternativesProblems(reference, { roles: {} } as never)).toEqual(['Alternatives: roles is not a part that is scored by name']);
    expect(alternativesProblems(reference, { types: { Claim: [''] } })).toEqual(['Alternatives: types Claim must be a list of names']);
  });
});
