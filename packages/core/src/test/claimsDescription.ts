import type { WorldDescription } from '../ontology/describe';

/**
 * A small world description for tests (platform spec 3.1, From a description): an insurance claims operation, as the
 * modeling skill might propose it. Fictional; for tests only.
 */
export const claimsDescription = (): WorldDescription => ({
  world: { name: 'claims', label: 'Claims', purpose: 'An insurance claims operation: policies, the claims made on them and the adjusters who settle them.' },
  types: [
    {
      label: 'Policy',
      plural: 'Policies',
      purpose: 'A contract of insurance with a customer.',
      prefix: 'POL',
      properties: [
        { label: 'holder', kind: 'text', source: 'Every policy has a holder.' },
        { label: 'renews on', kind: 'date' },
      ],
      states: [{ label: 'Status', values: [{ label: 'active' }, { label: 'lapsed', exit: true }] }],
    },
    {
      label: 'Claim',
      plural: 'Claims',
      purpose: 'A request for payment under a policy.',
      prefix: 'CLM',
      properties: [
        { label: 'summary', kind: 'text' },
        { label: 'amount', kind: 'number', addsUp: true },
        { label: 'respond by', kind: 'date', deadline: true },
      ],
      states: [
        { label: 'Status', values: [{ label: 'open' }, { label: 'assessed' }, { label: 'settled' }, { label: 'closed' }, { label: 'denied', exit: true }] },
        { label: 'Kind', classifies: true, values: [{ label: 'property' }, { label: 'auto' }] },
      ],
    },
  ],
  relationships: [{ label: 'made under', inverse: 'has claims', from: 'Claim', to: 'Policy', one: true, partOf: true }],
  methods: [
    { label: 'Assess claim', purpose: 'Records the adjuster’s assessment.', on: 'Claim', inputs: [{ label: 'Finding', kind: 'text' }], needs: [{ states: 'Status', values: ['open'] }], moves: [{ states: 'Status', to: 'assessed' }] },
    { label: 'Settle claim', purpose: 'Pays the claim.', on: 'Claim', needs: [{ states: 'Status', values: ['assessed'] }], moves: [{ states: 'Status', to: 'settled' }] },
    { label: 'Deny claim', purpose: 'Refuses the claim.', on: 'Claim', needs: [{ states: 'Status', values: ['open', 'assessed'] }], moves: [{ states: 'Status', to: 'denied' }] },
    { label: 'Reopen claim', purpose: 'Opens a settled or denied claim again.', on: 'Claim', needs: [{ states: 'Status', values: ['settled', 'denied'] }], moves: [{ states: 'Status', to: 'open' }] },
  ],
  roles: [
    { label: 'Adjuster', purpose: 'Assesses and settles claims.', reaches: ['Claim', 'Policy'], runs: ['Assess claim', 'Settle claim', 'Deny claim'], creates: ['Claim'], edits: ['Claim'] },
    { label: 'Claims manager', purpose: 'Oversees claims and reopens them.', reaches: ['Claim', 'Policy'], runs: ['Reopen claim'], creates: ['Policy'], edits: ['Policy'] },
  ],
  people: [
    { name: 'Ava Lindqvist', roles: ['Claims manager'] },
    { name: 'Tomás Reyes', roles: ['Adjuster'] },
  ],
  examples: [
    { type: 'Policy', identifier: 'POL-1', properties: { holder: 'Harbor Bakery', 'renews on': '2027-03-01' } },
    { type: 'Claim', identifier: 'CLM-1', properties: { summary: 'Water damage in the storeroom', amount: 4200, 'respond by': '2027-01-10' }, states: { Kind: 'property' }, links: { 'made under': 'POL-1' } },
    { type: 'Claim', identifier: 'CLM-2', properties: { summary: 'Delivery van rear-ended' }, states: { Status: 'assessed', Kind: 'auto' }, links: { 'made under': 'POL-1' } },
  ],
});

/** The same operation with more claims on its policy, and an auditor who only reads them. */
export const busyClaimsDescription = (): WorldDescription => {
  const d = claimsDescription();
  for (let i = 3; i <= 8; i++) {
    d.examples!.push({
      type: 'Claim', identifier: `CLM-${i}`, properties: { summary: `Claim ${i}`, amount: i * 1000, 'respond by': i === 3 ? '2026-12-01' : '2027-02-01' },
      states: { Status: ['open', 'assessed', 'settled'][i % 3], Kind: i % 4 ? 'auto' : 'property' }, links: { 'made under': 'POL-1' },
    });
  }
  d.roles.push({ label: 'Auditor', purpose: 'Reads claims.', reaches: ['Claim', 'Policy'] });
  d.people.push({ name: 'Kim Vale', roles: ['Auditor'] });
  return d;
};
