import type { WorldDescription } from '../ontology/describe';

/** A second area, fraud referrals, which also has a Claim: fictional, for tests only. */
export const fraudDescription = (): WorldDescription => ({
  world: { name: 'fraud', label: 'Fraud', purpose: 'Referrals of suspicious claims and their investigation.' },
  types: [
    {
      label: 'Claim',
      plural: 'Claims',
      purpose: 'A claim under investigation.',
      prefix: 'CLM',
      properties: [
        { label: 'summary', kind: 'text' },
        { label: 'risk score', kind: 'whole number' },
      ],
      states: [{ label: 'Kind', classifies: true, values: [{ label: 'property' }, { label: 'auto' }] }],
    },
    {
      label: 'Referral',
      plural: 'Referrals',
      purpose: 'A suspicion of fraud passed to the investigators.',
      prefix: 'REF',
      properties: [{ label: 'reason', kind: 'text' }],
      states: [{ label: 'Status', values: [{ label: 'open' }, { label: 'investigating' }, { label: 'closed', exit: true }] }],
    },
  ],
  relationships: [{ label: 'concerns', inverse: 'referrals', from: 'Referral', to: 'Claim', one: true }],
  methods: [{ label: 'Investigate referral', purpose: 'Starts the investigation.', on: 'Referral', needs: [{ states: 'Status', values: ['open'] }], moves: [{ states: 'Status', to: 'investigating' }] }],
  roles: [{ label: 'Investigator', purpose: 'Investigates referrals.', reaches: ['Referral', 'Claim'], runs: ['Investigate referral'], edits: ['Referral'] }],
  people: [{ name: 'Inès Okoro', roles: ['Investigator'] }],
  examples: [
    { type: 'Claim', identifier: 'CLM-7', properties: { summary: 'Third water claim this year', 'risk score': 82 }, states: { Kind: 'property' } },
    { type: 'Referral', identifier: 'REF-1', properties: { reason: 'Repeated claims' }, links: { concerns: 'CLM-7' } },
  ],
});
