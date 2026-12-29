import { describe, expect, it } from 'vitest';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { validateView } from '@pablo/pack-patternfly/validateView';
import { claimsDescription } from '@pablo/core/test/claimsDescription';
import type { ConversationView, MethodComposition } from '../data/client';
import { buildTalkReview } from './composeView';
import { inWords, parseWorldDescription, worldDescriptionSections, joinsSections, parseJoins } from './worldDescriptionView';

// A proposed world description, read in the person's terms (design system spec 5.1, Talk it through).

/** Every label in a view, in order. */
const labels = (node: ViewNode): string[] => [...(typeof node.props?.label === 'string' ? [node.props.label] : []), ...(node.children ?? []).flatMap(labels)];
/** The quotes in a view. */
const quotes = (node: ViewNode): string[] => [...(node.component === 'Content' && node.props?.component === 'blockquote' ? [String(node.props.label)] : []), ...(node.children ?? []).flatMap(quotes)];
const root = (sections: ViewNode[][]): ViewNode => ({ component: 'Stack', children: sections.map((children) => ({ component: 'StackItem', children })) });

const sourced = () => {
  const d = claimsDescription();
  d.world.source = 'We settle insurance claims for small businesses.';
  d.types[1].source = 'A claim is open, then assessed, settled and closed, unless we deny it.';
  // Never said: it must not show as the person's words.
  d.types[0].source = 'Policies renew every year.';
  return d;
};
const said = ['We settle insurance claims   for small businesses.', 'A claim is open, then assessed, settled and closed, unless we deny it.'];

describe('a world description, read part by part', () => {
  it('has a section for each part it holds, in order, never its form', () => {
    const sections = worldDescriptionSections(claimsDescription(), []);
    expect(sections.map((s) => s[0].props?.label)).toEqual(['The world', 'The things', 'How they relate', 'The changes and their rules', 'Who does what', 'The people', 'To try it with']);
    const all = labels(root(sections));
    expect(all).toContain('Status: open, then assessed, then settled, then closed; it can end early as denied.');
    expect(all).toContain('Kind, chosen when one is made: property and auto.');
    expect(all).toContain('Its details: summary (text), amount (number, adds up) and respond by (date, a deadline).');
    expect(all).toContain('Each claim is made under one policy, and is part of it.');
    expect(all).toContain('On a claim, when Status is open or assessed: Status becomes denied.');
    expect(all).toContain('Can assess claim, settle claim and deny claim.');
    expect(all).toContain('3 examples to try it with: POL-1, CLM-1 and CLM-2.');
    expect(all.some((l) => l.includes('{') || l.includes('"label"'))).toBe(false);
  });

  it('shows the areas of work and where each role works, when the world has them', () => {
    const d = claimsDescription();
    d.domains = [{ label: 'Underwriting', purpose: 'Writing policies.' }, { label: 'Claims handling', purpose: 'Settling claims.' }];
    d.types[0].domain = 'Underwriting';
    d.types[1].domain = 'Claims handling';
    d.roles[1].worksIn = ['Claims handling', 'Underwriting'];
    const all = labels(root(worldDescriptionSections(d, [])));
    expect(all).toEqual(expect.arrayContaining(['Areas of work', 'Underwriting', 'Writing policies.', 'In Claims handling.', 'Works in Claims handling and Underwriting, mainly Claims handling.']));
  });

  it('reads who sees what where it belongs: in the things, changes, roles and people, never as a section of its own', () => {
    const d = claimsDescription();
    d.types[0].scopeRoot = true;
    d.types[1].personalData = true;
    d.types[1].scopedBy = ['made under'];
    d.types[1].properties = [{ label: 'claimant', kind: 'text', identifiesPerson: true }, { label: 'medical note', kind: 'text', sensitive: true }];
    d.methods![0].records = 'assessed by';
    d.methods![1].signature = 'Approval: I approve paying this claim.';
    d.methods![1].notBy = ['assessed by'];
    d.roles[0].scoped = true;
    d.roles[0].sees = [{ type: 'Claim', property: 'medical note' }];
    d.roles[1].doesNotSee = [{ type: 'Claim', property: 'claimant' }];
    d.people[1].assignedTo = ['POL-1'];
    const sections = worldDescriptionSections(d, []);
    expect(sections.map((s) => s[0].props?.label)).toEqual(['The world', 'The things', 'How they relate', 'The changes and their rules', 'Who does what', 'The people', 'To try it with']);
    expect(labels(root(sections))).toEqual(
      expect.arrayContaining([
        'People in some roles work only within the policies they are assigned to.',
        'It holds details about a person.',
        'Its details: claimant (text, names the person) and medical note (text, seen only by some roles).',
        'It belongs where its people work as it is made under a policy.',
        'It records who made it, as assessed by.',
        'It is signed, meaning: Approval: I approve paying this claim.',
        'The person recorded as assessed by may not make it.',
        'Works only within the policies its people are assigned to.',
        "Also sees a claim's medical note, which only some roles see.",
        "Does not see a claim's claimant.",
        'Assigned to POL-1.',
      ]),
    );
  });

  it('quotes a part’s source only where the person said it word for word', () => {
    expect(quotes(root(worldDescriptionSections(sourced(), said)))).toEqual([
      '“We settle insurance claims for small businesses.”',
      '“A claim is open, then assessed, settled and closed, unless we deny it.”',
    ]);
  });

  it('is shown as written when it is not a world description', () => {
    expect(parseWorldDescription('not json')).toBeUndefined();
    expect(parseWorldDescription('{"world": {}}')).toBeUndefined();
    expect(parseWorldDescription(JSON.stringify(claimsDescription()))?.world.label).toBe('Claims');
    expect(inWords(['a'])).toBe('a');
    expect(inWords(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('Review the proposal, for a world description', () => {
  const object = { iri: 'urn:DM-1', identifier: 'DM-1', type: 'urn:DomainModel', typeLabel: 'Domain model', title: 'Claims', pluralLabel: 'Domain models', state: {} };
  const composition: MethodComposition = {
    method: 'urn:ShapeDomainModel', label: 'Shape the domain model', archetype: { archetype: 'urn:TalkItThrough', label: 'Talk it through' }, steps: [], object,
    inputs: [{ name: 'description', label: 'Domain description', kind: 'text', worldDescription: true }],
  };
  const at = '2026-12-18T10:00:00Z';
  const conversation = (value: string): ConversationView => ({
    conversation: 'urn:c', skill: 'urn:Modeling', skillLabel: 'Modeling', method: composition.method, methodLabel: 'Shape the domain model', object: object.iri, objectIdentifier: 'DM-1', status: 'open',
    turns: [{ speaker: 'skill', text: 'What does your team keep track of?', at }, ...said.map((text) => ({ speaker: 'person' as const, text, at }))],
    questionsAnswered: 2,
    proposal: {
      proposal: 'urn:p', skill: 'urn:Modeling', label: 'Modeling', version: '1.0', method: composition.method, ranBy: { model: 'claude-opus-5-5' }, reasoning: 'From what you said.',
      values: [{ name: 'description', label: 'Domain description', value, valueLabel: value, restsOn: [], quotes: [said[0]] }], restsOn: [], generatedAt: at,
    },
  });

  it('reads it part by part, with the person’s words, and validates against the catalog', () => {
    const view = buildTalkReview(composition, { status: 'open', conversation: conversation(JSON.stringify(sourced())) });
    expect(validateView(view)).toEqual({ valid: true, errors: [] });
    const all = labels(view.root);
    expect(all).toEqual(expect.arrayContaining(['Review the proposal', 'The things', 'Who does what', 'Accept']));
    expect(all).not.toContain('Domain description');
    expect(quotes(view.root)).toHaveLength(2);
  });

  it('shows a value as written when it does not read as a world description', () => {
    const all = labels(buildTalkReview(composition, { status: 'open', conversation: conversation('Claims, policies') }).root);
    expect(all).toEqual(expect.arrayContaining(['Domain description', 'Claims, policies']));
  });
});

describe('Review the proposal, for joins (design system spec 5.1, Talk it through)', () => {
  const proposed = {
    world: { name: 'claims-operation', label: 'Claims operation', purpose: 'Claims and the fraud they sometimes hide.' },
    joins: {
      same: [{ first: { domain: 'Claims', type: 'Claim' }, second: { domain: 'Fraud', type: 'Claim' }, source: 'it is the same claim' }],
      renames: [{ domain: 'Fraud', kind: 'role' as const, label: 'Analyst', to: 'Fraud analyst' }],
      relationships: [{ label: 'raised from', inverse: 'referrals', from: 'Referral', to: 'Claim', one: true }],
      widens: [{ role: 'Adjuster', worksIn: ['Fraud'], reaches: ['Referral'], sees: [{ type: 'Referral', property: 'informant' }] }],
    },
  };

  it('reads as joins only when the text is joins', () => {
    expect(parseJoins(JSON.stringify(proposed))?.world.label).toBe('Claims operation');
    expect(parseJoins('not json')).toBeUndefined();
    expect(parseJoins(JSON.stringify({ world: proposed.world, joins: [] }))).toBeUndefined();
  });

  it('reads part by part: the world, the things that are one, the names, what crosses and who works across', () => {
    const sections = joinsSections(proposed, ['Yes, it is the same claim in both.']);
    expect(sections.map((s) => s[0].props!.label)).toEqual(['The world', 'One thing in both', 'Called differently here', 'How they relate', 'Working across areas']);
    const all = JSON.stringify(sections);
    for (const phrase of [
      'The Claim of Claims and the Claim of Fraud are one thing, called Claim.',
      '“it is the same claim”',
      'The role Analyst of Fraud is called Fraud analyst here.',
      'Each referral is raised from one claim.',
      'Also works in Fraud.',
      'Also sees Referral.',
      "Also sees a referral's informant, which only some roles see.",
    ])
      expect(all).toContain(phrase);
  });
});
