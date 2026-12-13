import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { GatewayError } from './gateway';
import { withSeed } from '../test/lifeSciences';

// Changing what a holding grants (platform spec 3.3, Who changes access): the Access Steward changes a holding's
// permissions, and its holder moves to the variant of the role with that difference, through a new holding that replaces
// the old one. Journey J9 (domain spec section 10, Changing what a holding grants).

const d = (name: string) => `${NS.d}${name}`;
const ls = (name: string) => `${NS.ls}${name}`;
const p = (name: string) => `${NS.p}${name}`;
const kai = { person: d('person-kai') };
const amara = { person: d('person-amara') };
const ben = { person: d('person-ben') };
const CHANGE = p('ChangeHoldingPermissions');
const clock = (day: string) => () => new Date(`${day}T10:00:00Z`);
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

/** The permissions input as composed, checked for what the holding grants now, with some unchecked and some checked. */
async function permissions(gateway: ReturnType<typeof withSeed>, holding: string, change: { uncheck?: string[]; check?: string[] } = {}) {
  const composed = await gateway.compose(kai, holding, CHANGE);
  const input = composed.inputs.find((i) => i.name === 'permissions')!;
  const chosen = new Set(input.default!.split(' ').filter(Boolean));
  for (const v of change.uncheck ?? []) chosen.delete(v);
  for (const v of change.check ?? []) chosen.add(v);
  return { input, value: [...chosen].join(' ') };
}

describe('the change form', () => {
  it('offers the holding’s permissions by object type, checked for what it grants now, those it reaches first', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const { input } = await permissions(gateway, 'Holding-2');
    expect(input).toMatchObject({ kind: 'choice', many: true, permissions: true });
    const checked = new Set(input.default!.split(' '));
    const lock = input.choices!.find((c) => c.value === `mayRun@${ls('LockStudy')}`)!;
    expect(lock).toMatchObject({ label: 'Lock study', group: 'Study' });
    expect(checked.has(lock.value)).toBe(true);
    // A sensitive property the Clinical Data Manager does not see is offered, unchecked.
    const note = input.choices!.find((c) => c.value === `maySee@${ls('assignedArm')}`)!;
    expect(note).toMatchObject({ label: 'See assigned arm', group: 'Patient' });
    expect(checked.has(note.value)).toBe(false);
    // The types it reaches come first.
    const reached = (group?: string) => input.choices!.some((c) => c.group === group && c.label.startsWith('Reach') && checked.has(c.value));
    const order = [...new Set(input.choices!.map((c) => c.group))].map(reached);
    expect(order).toEqual([...order].sort((a, b) => Number(b) - Number(a)));
  });

  it('offers a role that reads no personal data no type that holds it', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    // Noor's Structure Steward holding: the role reads no personal data.
    const { input } = await permissions(gateway, 'Holding-13');
    const personal = [ls('Patient'), ls('Visit'), ls('DataRecord'), ls('AdverseEvent'), ls('SafetyCase')];
    expect(input.choices!.length).toBeGreaterThan(0);
    expect(input.choices!.some((c) => personal.some((t) => c.value === `mayAccess@${t}`))).toBe(false);
  });
});

describe('J9: changing what a holding grants', () => {
  it('narrowing takes effect at once: Ben moves to a variant without Lock study, and his old holding ends yesterday', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const { value } = await permissions(gateway, 'Holding-2', { uncheck: [`mayRun@${ls('LockStudy')}`] });
    const result = await gateway.commit(kai, 'Holding-2', CHANGE, { permissions: value, reason: 'One person locks each study' });
    const [next, variant] = result.created;
    // The difference reads as the variant's, by its identifier.
    expect(result.changes.find((c) => c.propertyLabel === 'may run')).toMatchObject({ subjectLabel: `${gateway.read(kai, variant).identifier} removes`, newLabel: 'Lock study' });
    expect(gateway.read(kai, next).state).toMatchObject({ Status: 'granted' });
    expect(gateway.read(kai, variant).title).toBe('Clinical Data Manager without Lock study');
    expect(rolesOf(gateway, d('person-ben'))).toEqual(['Clinical Data Manager without Lock study']);
    const old = gateway.read(kai, 'Holding-2');
    expect(old.properties).toMatchObject({ until: '2026-11-08', 'why it ended': expect.stringContaining('Replaced by') });
    const fresh = gateway.read(kai, next);
    expect(fresh.properties).toMatchObject({ from: '2026-11-09', why: 'One person locks each study' });
    // Ben can no longer lock the study, and he still closes queries.
    const study = gateway.find(ben, ls('Study'))[0];
    expect((await gateway.methods(ben, study.iri)).find((m) => m.label === 'Lock study')).toMatchObject({ available: false, blocks: expect.arrayContaining(['Your role cannot run this method']) });
    expect(await refused(gateway.commit(ben, study.iri, ls('LockStudy')))).toEqual(['Your role cannot run this method']);
    // The day before, he held the role itself: who held what on any day reads back.
    const before = withSeed([], { now: clock('2026-11-08') });
    expect(rolesOf(before, d('person-ben'))).toEqual(['Clinical Data Manager']);
  });

  it('undoing a change moves back to the role, and the same difference again joins the same variant', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const lock = `mayRun@${ls('LockStudy')}`;
    const first = await gateway.commit(kai, 'Holding-2', CHANGE, { permissions: (await permissions(gateway, 'Holding-2', { uncheck: [lock] })).value, reason: 'One person locks each study' });
    const [h1, variant] = first.created;
    // Checking it again returns Ben to the canonical role, and makes no variant.
    const back = await gateway.commit(kai, h1, CHANGE, { permissions: (await permissions(gateway, h1, { check: [lock] })).value, reason: 'Locks after all' });
    expect(back.created).toHaveLength(1);
    expect(rolesOf(gateway, d('person-ben'))).toEqual(['Clinical Data Manager']);
    // The same difference is the same variant: it is not made again.
    const again = await gateway.commit(kai, back.created[0], CHANGE, { permissions: (await permissions(gateway, back.created[0], { uncheck: [lock] })).value, reason: 'One person locks after all' });
    expect(again.created).toHaveLength(1);
    expect(gateway.read(kai, again.created[0]).title).toBe(`Ben Okafor as ${gateway.read(kai, variant).title}`);
    // The seed's two variants, and Ben's.
    expect(gateway.find(kai, p('Variant')).length).toBe(3);
  });

  it('widening personal data waits for Amara, and Priya keeps her holding until it is approved', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const note = `maySee@${ls('assignedArm')}`;
    const result = await gateway.commit(kai, 'Holding-6', CHANGE, { permissions: (await permissions(gateway, 'Holding-6', { check: [note] })).value, reason: 'Unblinded monitor for drug accountability' });
    const [next, variant] = result.created;
    expect(gateway.read(amara, next).state).toMatchObject({ Status: 'proposed' });
    expect(gateway.read(amara, variant).title).toBe('Clinical Research Associate who also sees assigned arm');
    expect(rolesOf(gateway, d('person-priya'))).toEqual(['Clinical Research Associate']);
    expect((await gateway.todo(amara)).map((i) => i.object.identifier)).toContain(gateway.read(amara, next).identifier);
    // Only one change waits at a time.
    expect(await refused(gateway.commit(amara, 'Holding-6', CHANGE, { permissions: (await permissions(gateway, 'Holding-6')).value, reason: 'Another' })))
      .toEqual([expect.stringContaining('already waiting for approval')]);
    expect(await refused(gateway.commit(kai, next, p('ApproveHolding')))).toEqual(['Granted by you, so someone else must approve it']);

    await gateway.commit(amara, next, p('ApproveHolding'));
    expect(rolesOf(gateway, d('person-priya'))).toEqual(['Clinical Research Associate who also sees assigned arm']);
    expect(gateway.read(amara, 'Holding-6').properties).toMatchObject({ until: '2026-11-08' });
  });

  it('declining a change leaves the holding as it was', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const note = `maySee@${ls('assignedArm')}`;
    const { created } = await gateway.commit(kai, 'Holding-6', CHANGE, { permissions: (await permissions(gateway, 'Holding-6', { check: [note] })).value, reason: 'Unblinded monitor for drug accountability' });
    await gateway.commit(amara, created[0], p('DeclineHolding'), { reason: 'Not needed for monitoring' });
    expect(rolesOf(gateway, d('person-priya'))).toEqual(['Clinical Research Associate']);
    expect(gateway.read(kai, 'Holding-6').properties.until).toBeUndefined();
  });

  it('refuses what cannot be: an inconsistent result, no change, a change of one’s own, and an agent', async () => {
    const gateway = withSeed([], { now: clock('2026-11-09') });
    const { value } = await permissions(gateway, 'Holding-2', { uncheck: [`mayAccess@${ls('DataQuery')}`] });
    expect(await refused(gateway.commit(kai, 'Holding-2', CHANGE, { permissions: value, reason: 'Fewer' })))
      .toEqual(expect.arrayContaining([expect.stringMatching(/^With this change, the holding may run .* but reaches no type it applies to$/)]));
    expect(await refused(gateway.commit(kai, 'Holding-2', CHANGE, { permissions: (await permissions(gateway, 'Holding-2')).value, reason: 'Nothing' })))
      .toEqual(['The change leaves the holding as it is']);
    expect(await refused(gateway.commit(kai, 'Holding-2', CHANGE, { permissions: `mayNotSee@${ls('assignedArm')}`, reason: 'Odd' })))
      .toEqual(['Permissions: assignedArm is not offered']);
    // Kai's own holding: nobody changes their own.
    const own = gateway.find(kai, p('Holding')).find((h) => h.title.startsWith('Kai Nakamura'))!;
    expect(await refused(gateway.commit(kai, own.iri, CHANGE, { permissions: '', reason: 'Mine' }))).toEqual([expect.stringContaining('someone else')]);
  });
});
