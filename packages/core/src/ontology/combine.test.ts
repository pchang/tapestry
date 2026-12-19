// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { compiledWorld } from '../gateway/node';
import { claimsDescription } from '../test/claimsDescription';
import { combineWorld, compileJoinedWorld, type JoinedWorldDescription, type Joins } from './combine';
import { DescriptionError, type WorldDescription } from './describe';
import { NS } from './ontology';

// Domains described apart, and joined (platform spec 3.1): each area complete alone, joined by joins that name only their
// things; things declared the same merge where they agree and are refused, naming both, where they do not.
vi.setConfig({ testTimeout: 60_000 });

const OPS = 'https://w3id.org/lsh-platform/worlds/claims-operation#';
const tomas = { person: `${NS.d}person-tomas-reyes` };
const ines = { person: `${NS.d}person-ines-okoro` };

/** A second area, fraud referrals, which also has a Claim: fictional, for tests only. */
const fraudDescription = (): WorldDescription => ({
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

const joined = (joins: Joins = {}, change?: (claims: WorldDescription, fraud: WorldDescription) => void): JoinedWorldDescription => {
  const claims = claimsDescription();
  const fraud = fraudDescription();
  change?.(claims, fraud);
  return { world: { name: 'claims-operation', label: 'Claims operation', purpose: 'Claims and the fraud they sometimes hide.' }, uses: [claims, fraud], joins };
};

const same: Joins['same'] = [{ first: { domain: 'Claims', type: 'Claim' }, second: { domain: 'Fraud', type: 'Claim' } }];
const across: Joins = {
  same,
  methods: [{ label: 'Refer to fraud', purpose: 'Passes a suspicious claim to the investigators.', on: 'Claim', needs: [{ states: 'Status', values: ['open', 'assessed'] }], moves: [{ states: 'Status', to: 'denied' }] }],
  widens: [{ role: 'Adjuster', worksIn: ['Fraud'], reaches: ['Referral'], runs: ['Refer to fraud'] }],
};

function refused(input: unknown): string[] {
  try {
    combineWorld(input);
  } catch (e) {
    if (e instanceof DescriptionError) return e.reasons;
    throw e;
  }
  throw new Error('The joined world was not refused');
}

describe('a joined world', () => {
  it('is one world with a domain for each area, its shared thing merged where the areas agree', async () => {
    const d = combineWorld(joined(across));
    expect(d.domains!.map((x) => x.label)).toEqual(['Claims', 'Fraud']);
    const claim = d.types.filter((t) => t.label === 'Claim');
    expect(claim).toHaveLength(1);
    // Both areas' properties and states; the Kind both have is one.
    expect(claim[0].properties!.map((p) => p.label)).toEqual(['summary', 'amount', 'respond by', 'risk score']);
    expect(claim[0].states!.map((s) => s.label)).toEqual(['Status', 'Kind']);
    expect(claim[0]).toMatchObject({ domain: 'Claims', alsoIn: ['Fraud'] });
    // People keep their areas' roles; the widened adjuster works in both.
    expect(d.roles.find((r) => r.label === 'Adjuster')).toMatchObject({ worksIn: ['Claims', 'Fraud'], runs: ['Assess claim', 'Settle claim', 'Deny claim', 'Refer to fraud'] });

    const { world, gateway } = await compiledWorld(joined(across));
    expect(world.namespace).toBe(OPS);
    // The investigator sees claims listed in Fraud, beside referrals, though a claim belongs to Claims.
    expect(gateway.navigation(ines).flatMap((n) => n.types.map((t) => t.label))).toEqual(expect.arrayContaining(['Claim', 'Referral']));
    expect(gateway.read(ines, 'CLM-7').title).toBe('Third water claim this year');
    // The joins' method crosses: the adjuster refers a claim.
    await gateway.commit(tomas, 'CLM-1', `${OPS}ReferToFraud`);
    expect(gateway.read(tomas, 'CLM-1').state.Status).toBe('denied');
  });

  it('compiles the same every time', () => {
    expect(compileJoinedWorld(joined(across))).toEqual(compileJoinedWorld(joined(across)));
  });

  it('refuses two things that would make one term, naming both, unless declared the same or renamed', () => {
    expect(refused(joined())).toContain('Type Claim in Claims and type Claim in Fraud make the same term: declare them the same or rename one');
    const renamed = combineWorld(joined({ renames: [{ domain: 'Fraud', kind: 'type', label: 'Claim', to: 'Suspect claim', plural: 'Suspect claims' }] }, (_c, f) => {
      f.types[0].prefix = 'SC';
      f.examples![0].identifier = 'SC-7';
      f.examples![1].links = { concerns: 'SC-7' };
    }));
    expect(renamed.types.map((t) => t.label)).toEqual(['Policy', 'Claim', 'Suspect claim', 'Referral']);
    expect(renamed.relationships!.find((r) => r.label === 'concerns')).toMatchObject({ from: 'Referral', to: 'Suspect claim' });
    expect(renamed.roles.find((r) => r.label === 'Investigator')!.reaches).toEqual(['Referral', 'Suspect claim']);
  });

  it('refuses a conflict between things declared the same, naming both parts', () => {
    expect(refused(joined({ same }, (_c, f) => {
      f.types[0].properties![0].kind = 'number';
      f.examples![0].properties!.summary = 3;
    }))).toEqual(["Claim: Claims's summary is text and Fraud's is a number"]);
    expect(refused(joined({ same }, (_c, f) => f.types[0].states![0].values.reverse()))).toEqual([
      "Claim: Claims's Kind is property and auto and Fraud's is auto and property; they must be the same values, in the same order",
    ]);
    expect(refused(joined({ same }, (_c, f) => {
      f.types[0].prefix = 'SUS';
      f.examples![0].identifier = 'SUS-7';
      f.examples![1].links = { concerns: 'SUS-7' };
    }))).toEqual(["Claim: Claims's prefix is CLM and Fraud's is SUS; name the prefix the joined type takes"]);
  });

  it('gives a joined type the prefix the joins name, and its examples and links follow', () => {
    const d = combineWorld(joined({ same: [{ ...same[0], prefix: 'CL' }] }, (_c, f) => {
      f.types[0].prefix = 'SUS';
      f.examples![0].identifier = 'SUS-7';
      f.examples![1].links = { concerns: 'SUS-7' };
    }));
    expect(d.types.find((t) => t.label === 'Claim')!.prefix).toBe('CL');
    expect(d.examples!.map((e) => e.identifier)).toEqual(['POL-1', 'CL-1', 'CL-2', 'CL-7', 'REF-1']);
    expect(d.examples!.find((e) => e.identifier === 'CL-1')!.links).toEqual({ 'made under': 'POL-1' });
    expect(d.examples!.find((e) => e.identifier === 'REF-1')!.links).toEqual({ concerns: 'CL-7' });
  });

  it('keeps differently named states of things declared the same, and refuses a property against states', () => {
    const d = combineWorld(joined({ same }, (_c, f) => f.types[0].states!.push({ label: 'Review', values: [{ label: 'unreviewed' }, { label: 'cleared' }] })));
    expect(d.types.find((t) => t.label === 'Claim')!.states!.map((s) => s.label)).toEqual(['Status', 'Kind', 'Review']);
    expect(refused(joined({ same }, (_c, f) => f.types[0].properties!.push({ label: 'Status', kind: 'text' })))).toEqual(["Claim: Claims's Status is states and Fraud's is a property"]);
  });

  it('refuses parts of different areas that would make one term, and example identifiers given twice', () => {
    expect(refused(joined({ same }, (_c, f) => {
      f.roles[0].label = 'Adjuster';
      f.people[0].roles = ['Adjuster'];
    }))).toContain('Role Adjuster in Claims and role Adjuster in Fraud make the same term: rename one');
    expect(refused(joined({ same }, (_c, f) => {
      f.examples![0].identifier = 'CLM-1';
      f.examples![1].links = { concerns: 'CLM-1' };
    }))).toContain('Example CLM-1 is in Claims and in Fraud: number one of them apart');
  });

  it('needs each domain description to be complete alone, and one area', () => {
    expect(refused(joined({}, (_c, f) => (f.roles[0].runs = ['Close referral'])))).toContain('Fraud: Role Investigator: there is no method Close referral');
    expect(refused({ ...joined(), uses: [claimsDescription(), claimsDescription()] })).toContain('Domain Claims is used twice');
    expect(refused({ ...joined(), uses: Array.from({ length: 13 }, claimsDescription) })).toEqual(['The joined world uses more than 12 domain descriptions']);
  });

  it('lets the joins name only what the areas have', () => {
    expect(refused(joined({ same: [{ first: { domain: 'Claims', type: 'Claim' }, second: { domain: 'Safety', type: 'Case' } }] }))).toContain(
      'Claim in Claims and Case in Safety: there is no domain Safety among those used',
    );
    expect(() => compileJoinedWorld(joined({ ...across, methods: [{ ...across.methods![0], on: 'Payment' }] }))).toThrow(/there is no type Payment/);
  });

  it('never changes the domain descriptions it uses', () => {
    const input = joined(across);
    const before = JSON.stringify(input.uses);
    combineWorld(input);
    expect(JSON.stringify(input.uses)).toBe(before);
  });
});
