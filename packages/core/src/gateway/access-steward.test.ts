import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { GatewayError } from './gateway';
import { withSeed } from '../test/lifeSciences';

// Who changes access (platform spec 3.3): the Access Steward grants and ends dated holdings; a grant that widens someone's
// access to personal data waits for a second Access Steward; nobody grants, approves or ends their own. Journey J8
// (domain spec section 10, Granting access).

const d = (name: string) => `${NS.d}${name}`;
const ls = (name: string) => `${NS.ls}${name}`;
const p = (name: string) => `${NS.p}${name}`;
const kai = { person: d('person-kai') };
const amara = { person: d('person-amara') };
const marcus = { person: d('person-marcus') };
const clock = (day: string) => () => new Date(`${day}T10:00:00Z`);
// Each test loads the seed graph and validates it on every commit, which takes a few seconds.
vi.setConfig({ testTimeout: 30_000 });

async function refused(promise: Promise<unknown> | (() => unknown)) {
  try {
    await (typeof promise === 'function' ? promise() : promise);
  } catch (error) {
    expect(error).toBeInstanceOf(GatewayError);
    return (error as GatewayError).reasons;
  }
  throw new Error('expected the gateway to refuse');
}

const rolesOf = (gateway: ReturnType<typeof withSeed>, person: string) => gateway.people().find((x) => x.person === person)?.roles.map((r) => r.label) ?? [];

describe('the Access Steward', () => {
  it('works in the platform’s own Access domain, on holdings and variants, and reads no personal data', async () => {
    const gateway = withSeed();
    const navigation = gateway.navigation(kai);
    expect(navigation.map((n) => n.label)).toEqual(['Access']);
    expect(gateway.find(kai, p('Holding')).length).toBeGreaterThan(15);
    expect(await refused(() => gateway.find(kai, ls('Patient')))).toEqual(['Your role cannot read this type']);
  });

  it('grants a role that reaches no personal data at once, dated and with why', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    expect(rolesOf(gateway, d('person-rosa'))).toEqual(['Clinical Scientist', 'Medical Writer']);
    const { created } = await gateway.create(kai, p('Holding'), { holder: d('person-rosa'), holds: ls('Biostatistician'), heldFrom: '2026-11-09', grantReason: 'Covers the estimands while Tomás is away' });
    expect(gateway.read(kai, created[0]).state).toMatchObject({ Status: 'granted' });
    expect(rolesOf(gateway, d('person-rosa'))).toEqual(['Biostatistician', 'Clinical Scientist', 'Medical Writer']);
  });

  it('cannot grant a holding of its own, or a role for agents', async () => {
    const gateway = withSeed();
    expect(await refused(gateway.create(kai, p('Holding'), { holder: d('person-kai'), holds: p('StructureSteward'), heldFrom: '2026-11-09', grantReason: 'Mine' })))
      .toEqual([expect.stringContaining('Nobody grants a holding of their own (separation of duties)')]);
    const form = gateway.createForm(kai, p('Holding'));
    expect(form.fields.map((f) => f.label)).toEqual(['Person', 'Role', 'From', 'Why', 'Until']);
    const roles = form.fields.find((f) => f.name === 'holds')!.choices!.map((c) => c.label);
    expect(roles).toContain('ClinicalDataManager · Clinical Data Manager');
    expect(roles).toContain('Variant-1 · Drug Safety Physician who does not unblind');
    expect(roles.some((r) => r.includes('External CRO'))).toBe(false);
  });

  it('is refused to anyone else, and to agents', async () => {
    const gateway = withSeed();
    expect(await refused(() => gateway.createForm(marcus, p('Holding')))).toEqual(['Your role cannot create objects of this type']);
  });
});

describe('J8: granting access to personal data takes a second Access Steward', () => {
  it('starts with Kai’s grant to Marcus waiting, giving him nothing yet, on Amara’s To do and not on Kai’s', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    expect(rolesOf(gateway, d('person-marcus'))).toEqual(['Clinical Operations Lead']);
    expect(await refused(() => gateway.find(marcus, ls('Patient')))).toEqual(['Your role cannot read this type']);
    expect(gateway.read(amara, 'Holding-20').state).toMatchObject({ Status: 'proposed' });
    // Besides the open suggestions from the variants people hold (J10), on both Access Stewards' To do.
    const grants = async (who: typeof kai) => (await gateway.todo(who)).filter((i) => i.object.identifier.startsWith('Holding')).map((i) => [i.object.identifier, i.tasks.map((t) => t.label)]);
    expect(await grants(amara)).toEqual([['Holding-20', ['Approve', 'Decline']]]);
    expect(await grants(kai)).toEqual([]);
    expect(await refused(gateway.commit(kai, 'Holding-20', p('ApproveHolding')))).toEqual(['Granted by you, so someone else must approve it']);
  });

  it('a grant that widens access to personal data waits, and one that does not is in force at once', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const waits = await gateway.create(amara, p('Holding'), { holder: d('person-ingrid'), holds: ls('ClinicalResearchAssociate'), heldFrom: '2026-11-09', grantReason: 'Monitors the first site' });
    expect(gateway.read(amara, waits.created[0]).state).toMatchObject({ Status: 'proposed' });
    // Ben already reaches everything the Clinical Research Associate does, so it widens nothing.
    const atOnce = await gateway.create(amara, p('Holding'), { holder: d('person-ben'), holds: ls('ClinicalResearchAssociate'), heldFrom: '2026-11-09', grantReason: 'Monitors the first site' });
    expect(gateway.read(amara, atOnce.created[0]).state).toMatchObject({ Status: 'granted' });
  });

  it('Amara approves, so Marcus acts as both roles, and every act records which one it used', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    await gateway.commit(amara, 'Holding-20', p('ApproveHolding'));
    expect(rolesOf(gateway, d('person-marcus'))).toEqual(['Clinical Data Manager', 'Clinical Operations Lead']);
    expect(gateway.find(marcus, ls('Patient')).length).toBeGreaterThan(0);
    const commit = gateway.commits().at(-1)!;
    expect(commit).toMatchObject({ person: amara.person, actedAs: [p('AccessSteward')] });
  });

  it('a holding not yet begun, or ended, grants nothing', async () => {
    const before = withSeed([], { now: clock('2026-10-31') });
    await before.commit(amara, 'Holding-20', p('ApproveHolding'));
    expect(rolesOf(before, d('person-marcus'))).toEqual(['Clinical Operations Lead']);
    const after = withSeed([], { now: clock('2027-07-01') });
    await after.commit(amara, 'Holding-20', p('ApproveHolding'));
    expect(rolesOf(after, d('person-marcus'))).toEqual(['Clinical Operations Lead']);
  });

  it('Amara may decline it instead, with why, and it never grants anything', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    await gateway.commit(amara, 'Holding-20', p('DeclineHolding'), { reason: 'Data management is covered by the CRO' });
    expect(gateway.read(amara, 'Holding-20').state).toMatchObject({ Status: 'declined' });
    expect(rolesOf(gateway, d('person-marcus'))).toEqual(['Clinical Operations Lead']);
  });

  it('Kai ends it early, with why, needing no approval; Marcus cannot end his own; the record stays', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    await gateway.commit(amara, 'Holding-20', p('ApproveHolding'));
    expect(await refused(gateway.commit(marcus, 'Holding-20', p('EndHolding'), { lastDay: '2026-11-09', reason: 'Done' }))).toHaveLength(1);
    await gateway.commit(kai, 'Holding-20', p('EndHolding'), { lastDay: '2026-11-08', reason: 'The study locked early' });
    expect(rolesOf(gateway, d('person-marcus'))).toEqual(['Clinical Operations Lead']);
    expect(await refused(() => gateway.find(marcus, ls('Patient')))).toEqual(['Your role cannot read this type']);
    expect(gateway.read(kai, 'Holding-20').properties).toMatchObject({ until: '2026-11-08', 'why it ended': 'The study locked early' });
  });
});
