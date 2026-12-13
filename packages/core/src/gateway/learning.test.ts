// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { holdingsOf, permissionTokens, variantCounts, variantRules } from '../ontology/holdings';
import { Gateway, GatewayError } from './gateway';
import { withSeed } from '../test/lifeSciences';

// Learning from variants within an organization (platform spec 3.3, Learning from variants; 3.7, change a role's
// defaults). Journey J10 (domain spec section 10, Learning from variants).
vi.setConfig({ testTimeout: 120_000 });

const d = (n: string) => `${NS.d}${n}`;
const ls = (n: string) => `${NS.ls}${n}`;
const p = (n: string) => `${NS.p}${n}`;
const kai = { person: d('person-kai') };
const noor = { person: d('person-noor') };
const ben = { person: d('person-ben') };
const TODAY = '2026-12-13';
const clock = () => new Date(`${TODAY}T10:00:00Z`);
const CRA = ls('ClinicalResearchAssociate');
const CHANGE = p('ChangeHoldingPermissions');
const REQUERY = `mayRun@${ls('Requery')}`;

const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;

async function reasons(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error.reasons.join(' ');
    throw error;
  }
  throw new Error('expected the gateway to refuse');
}

/** Every person's permissions today, holding by holding, as comparable text. */
function everyonesPermissions(g: Gateway): Record<string, string[]> {
  const store = storeOf(g);
  const people = select(store, `SELECT ?x WHERE { ?x a p:Person } ORDER BY ?x`).map((r) => r.x);
  return Object.fromEntries(
    people.map((person) => [
      person,
      holdingsOf(store, person, TODAY)
        .map((h) => [...permissionTokens(h.permissions), ...[...h.permissions.notSee].map((x) => `mayNotSee@${x}`), ...[...h.permissions.access].map((x) => `mayAccess@${x}`)].sort().join(' '))
        .sort(),
    ]),
  );
}

/** The suggestions, by identifier, with what each is about and where it stands. */
const suggestions = (g: Gateway) =>
  Object.fromEntries(
    select(storeOf(g), `SELECT ?id ?kind ?status ?v ?n ?of WHERE { ?s a p:AccessSuggestion ; ls:identifier ?id ; p:suggestionKind ?kind ; p:suggestionStatus ?status ;
        p:aboutVariant ?v ; p:variantHolders ?n ; p:roleHolders ?of } ORDER BY ?id`).map((r) => [
      r.id,
      { kind: r.kind.split('-').pop(), status: r.status.split('-').pop(), variant: r.v, holders: `${r.n} of ${r.of}` },
    ]),
  );

/** The permissions input for a holding, as it is now, with some checked. */
async function checked(g: Gateway, holding: string, check: string[]) {
  const input = (await g.compose(kai, holding, CHANGE)).inputs.find((i) => i.name === 'permissions')!;
  return [...new Set([...input.default!.split(' ').filter(Boolean), ...check])].join(' ');
}

/** Kai accepts the monitors' variant as the role's default; Noor approves and applies it. Returns the change set. */
async function makeRequeryTheDefault(g: Gateway) {
  const drafted = await g.commit(kai, 'Suggestion-2', p('MakeDefault'), { reason: 'Monitors reopen answers to their own queries' });
  const changeSet = drafted.created[0];
  await g.commit(noor, changeSet, p('ApproveChangeSet'));
  await g.commit(noor, changeSet, p('ApplyChangeSet'));
  return changeSet;
}

describe('the rules, with the template’s numbers', () => {
  it('reads the life sciences numbers', () => {
    const g = withSeed([], { now: clock });
    expect(variantRules(storeOf(g))).toEqual({ commonAtLeast: 3, commonShare: 0.5, growingOverDays: 90, reviewHeldByOne: true });
  });

  it('counts holders today, and finds the monitors’ variant common and Dev’s held by one', () => {
    const store = storeOf(withSeed([], { now: clock }));
    const rules = variantRules(store)!;
    expect(variantCounts(store, CRA, TODAY, rules)).toEqual([{ variant: d('variant-cra-requery'), role: CRA, holders: 3, roleHolders: 4, before: 2, kind: 'common' }]);
    expect(variantCounts(store, ls('DrugSafetyPhysician'), TODAY, rules)).toEqual([
      { variant: d('variant-dsp-no-unblinding'), role: ls('DrugSafetyPhysician'), holders: 1, roleHolders: 2, before: 1, kind: 'heldByOne' },
    ]);
  });

  it('finds a variant growing when more than one person holds it and more do than at the window’s start, and nothing without numbers', () => {
    const store = storeOf(withSeed([], { now: clock }));
    const growingOnly = { growingOverDays: 90, reviewHeldByOne: false };
    expect(variantCounts(store, CRA, '2026-11-20', growingOnly)[0]).toMatchObject({ holders: 3, before: 2, kind: 'growing' });
    // Ninety days after Yuki's grant, it holds steady.
    expect(variantCounts(store, CRA, '2027-03-01', growingOnly)[0].kind).toBeUndefined();
    expect(variantCounts(store, CRA, TODAY, { reviewHeldByOne: false })[0].kind).toBeUndefined();
  });

  it('starts consistent: the seed’s open suggestions are exactly what the rules raise', () => {
    const g = withSeed([], { now: clock });
    const store = storeOf(g);
    const rules = variantRules(store)!;
    const roles = select(store, `SELECT DISTINCT ?r WHERE { ?v a p:Variant ; p:variantOf ?r }`).map((r) => r.r);
    const raised = roles.flatMap((role) => variantCounts(store, role, TODAY, rules)).filter((c) => c.kind);
    const open = Object.values(suggestions(g)).filter((s) => s.status === 'open');
    expect(open).toEqual(expect.arrayContaining(raised.map((c) => ({ kind: c.kind, status: 'open', variant: c.variant, holders: `${c.holders} of ${c.roleHolders}` }))));
    expect(open).toHaveLength(raised.length);
  });
});

describe('J10: learning from variants', () => {
  it('shows Kai two suggestions to review, on Home and To do', async () => {
    const g = withSeed([], { now: clock });
    expect(g.home(kai).metrics.find((m) => m.label === 'Suggestions to review')).toMatchObject({ count: 2, health: 'watch' });
    const todo = (await g.todo(kai)).map((i) => [i.object.identifier, i.object.title, i.tasks.map((t) => t.label)]);
    expect(todo).toEqual([
      ['Suggestion-1', 'Held by one: Drug Safety Physician who does not unblind', ['Dismiss']],
      ['Suggestion-2', 'Common: Clinical Research Associate who also runs Re-query', ['Dismiss', 'Make it the default']],
    ]);
    // A variant held by one is reviewed by changing the holding, never made the default.
    expect(await reasons(g.commit(kai, 'Suggestion-1', p('MakeDefault'), { reason: 'No' }))).toContain('Only a common or growing variant is suggested as a default');
  });

  it('dismissing records why, and a dismissed suggestion is not raised again while no more people hold the variant', async () => {
    const g = withSeed([], { now: clock });
    await g.commit(kai, 'Suggestion-1', p('DismissSuggestion'), { reason: 'By design: one physician per study unblinds' });
    const dismissed = g.read(kai, 'Suggestion-1');
    expect(dismissed.state).toMatchObject({ Status: 'dismissed' });
    expect(dismissed.properties).toMatchObject({ why: 'By design: one physician per study unblinds', closed: TODAY });
    // A change to any holding brings the suggestions up to date: Ben's narrowing raises one for his variant, held by one,
    // and Dev's dismissed variant stays dismissed.
    const narrowed = await g.commit(kai, 'Holding-2', CHANGE, {
      permissions: (await checked(g, 'Holding-2', [])).split(' ').filter((x) => x !== `mayRun@${ls('LockStudy')}`).join(' '),
      reason: 'One person locks each study',
    });
    const variant = narrowed.created[1];
    expect(suggestions(g)).toMatchObject({
      'Suggestion-1': { status: 'dismissed' },
      'Suggestion-3': { kind: 'heldByOne', status: 'open', variant, holders: '1 of 1' },
    });
    expect(Object.values(suggestions(g)).filter((s) => s.variant === d('variant-dsp-no-unblinding'))).toHaveLength(1);
  });

  it('Make it the default drafts and proposes a change set that Kai cannot approve, and only the Structure Steward can', async () => {
    const g = withSeed([], { now: clock });
    const drafted = await g.commit(kai, 'Suggestion-2', p('MakeDefault'), { reason: 'Monitors reopen answers to their own queries' });
    const [changeSet, operation] = drafted.created;
    const cs = g.read(kai, changeSet);
    expect(cs.state).toMatchObject({ Status: 'proposed' });
    expect(cs.title).toBe('Make "Clinical Research Associate who also runs Re-query" the defaults of Clinical Research Associate, from Suggestion-2: Monitors reopen answers to their own queries.');
    expect(g.read(kai, operation).title).toBe("Change a role's defaults: Clinical Research Associate to Clinical Research Associate who also runs Re-query");
    const accepted = g.read(kai, 'Suggestion-2');
    expect(accepted.state).toMatchObject({ Status: 'accepted' });
    expect(accepted.properties).toMatchObject({ why: 'Monitors reopen answers to their own queries', closed: TODAY });
    expect(accepted.links.find((l) => l.label === 'drafted')?.objects.map((o) => o.iri)).toEqual([changeSet]);
    // Kai drafted it and decides on no change set; Ben may decide on change sets, but roles are the Structure Steward's.
    expect(await reasons(g.commit(kai, changeSet, p('ApproveChangeSet')))).toBe('Your role cannot run this method');
    expect(await reasons(g.commit(ben, changeSet, p('ApproveChangeSet')))).toBe('Only an owner of Clinical Research Associate may decide on this: Structure Steward');
    expect((await g.todo(noor)).find((i) => i.object.iri === changeSet)?.tasks.map((t) => t.label)).toEqual(expect.arrayContaining(['Approve']));
  });

  it('applying it changes nobody’s access: the variant merges into the role, and Priya moves to the variant that undoes it', async () => {
    const g = withSeed([], { now: clock });
    const before = everyonesPermissions(g);
    const drafted = await g.commit(kai, 'Suggestion-2', p('MakeDefault'), { reason: 'Monitors reopen answers to their own queries' });
    const changeSet = drafted.created[0];

    const preview = await g.preview(noor, changeSet, p('ApproveChangeSet'));
    expect(preview.impact).toMatchObject({ notConforming: [], versions: ['LS&H life sciences roles 0.2.0 → 0.3.0'] });
    expect(preview.impact!.structure).toEqual([
      "Clinical Research Associate: its defaults become the permissions of Clinical Research Associate who also runs Re-query. Nobody's access changes.",
      'Clinical Research Associate who also runs Re-query merges into Clinical Research Associate',
      'New variant: Clinical Research Associate without Re-query',
      'Holding-21 (Lucía Gómez): now holds Clinical Research Associate, with the same permissions',
      'Holding-22 (Omar Farouk): now holds Clinical Research Associate, with the same permissions',
      'Holding-23 (Yuki Tanaka): now holds Clinical Research Associate, with the same permissions',
      'Holding-6 (Priya Natarajan): now holds Clinical Research Associate without Re-query, with the same permissions',
    ]);

    await g.commit(noor, changeSet, p('ApproveChangeSet'));
    await g.commit(noor, changeSet, p('ApplyChangeSet'));
    expect(everyonesPermissions(g)).toEqual(before);
    const store = storeOf(g);
    expect(select(store, `SELECT ?m WHERE { <${CRA}> p:mayRun ?m }`).map((r) => r.m)).toContain(ls('Requery'));
    expect(select(store, `SELECT ?r WHERE { <${d('variant-cra-requery')}> p:mergedInto ?r }`).map((r) => r.r)).toEqual([CRA]);
    expect(g.read(kai, 'Holding-21').title).toBe('Lucía Gómez as Clinical Research Associate');
    expect(g.read(kai, 'Holding-6').title).toBe('Priya Natarajan as Clinical Research Associate without Re-query');
    // Holdings are repointed in place, never ended, so the record reads the same on every day.
    expect(g.read(kai, 'Holding-6').properties.until).toBeUndefined();
    expect(g.read(noor, changeSet).properties.version).toBe('LS&H life sciences roles 0.2.0 → 0.3.0');
    // Priya is now the odd one out, so a review is suggested; the accepted suggestion stays accepted.
    expect(Object.values(suggestions(g)).filter((s) => s.status === 'open')).toEqual([
      { kind: 'heldByOne', status: 'open', variant: d('variant-dsp-no-unblinding'), holders: '1 of 2' },
      expect.objectContaining({ kind: 'heldByOne', status: 'open', holders: '1 of 4' }),
    ]);
    expect(suggestions(g)['Suggestion-2'].status).toBe('accepted');
  });

  it('rolling it back restores everything while nothing has changed since, and is refused once a holding has', async () => {
    const g = withSeed([], { now: clock });
    const before = everyonesPermissions(g);
    const changeSet = await makeRequeryTheDefault(g);
    const back = await g.preview(noor, changeSet, p('RollBackChangeSet'));
    expect(back.impact).toMatchObject({ notConforming: [], versions: ['LS&H life sciences roles 0.3.0 → 0.2.0'] });
    expect(back.impact!.structure).toEqual(expect.arrayContaining(['Clinical Research Associate who also runs Re-query is in use again', 'Holding-6 (Priya Natarajan): now holds Clinical Research Associate, with the same permissions']));
    await g.commit(noor, changeSet, p('RollBackChangeSet'));
    expect(everyonesPermissions(g)).toEqual(before);
    expect(g.read(kai, 'Holding-21').title).toBe('Lucía Gómez as Clinical Research Associate who also runs Re-query');
    // Priya's review is withdrawn; the monitors' variant, accepted at three holders, is not raised again.
    expect(Object.values(suggestions(g)).filter((s) => s.status === 'open')).toEqual([
      { kind: 'heldByOne', status: 'open', variant: d('variant-dsp-no-unblinding'), holders: '1 of 2' },
    ]);

    // Applied again, then Kai reviews Priya: checking Re-query moves her to the role, and her review is withdrawn.
    const g2 = withSeed([], { now: clock });
    const again = await makeRequeryTheDefault(g2);
    const review = Object.entries(suggestions(g2)).find(([, s]) => s.status === 'open' && s.holders === '1 of 4')![0];
    const moved = await g2.commit(kai, 'Holding-6', CHANGE, { permissions: await checked(g2, 'Holding-6', [REQUERY]), reason: 'Re-queries like the other monitors' });
    expect(g2.read(kai, moved.created[0]).title).toBe('Priya Natarajan as Clinical Research Associate');
    expect(suggestions(g2)[review].status).toBe('withdrawn');
    // Now the inverse would change what her holdings grant, so Noor cannot roll it back.
    expect(await reasons(g2.commit(noor, again, p('RollBackChangeSet')))).toBe(
      `Holding-6, ${g2.read(kai, moved.created[0]).identifier} have changed since this change set was applied, so rolling it back would change what they grant.`,
    );
  });

  it('refuses a default change for the platform’s own roles and for a variant of another role', async () => {
    const g = withSeed([], { now: clock });
    const created = await g.create(noor, p('ChangeSet'), { changeSummary: 'A test of the form route' });
    const changeSet = created.created[0];
    expect(await reasons(g.commit(noor, changeSet, p('ChangeRoleDefaults'), { role: 'AccessSteward', variant: 'Variant-2' }))).toContain(
      "Changing a role's defaults needs the role and one of its variants",
    );
    // Through the form, a variant of its own role is accepted.
    const ok = await g.commit(noor, changeSet, p('ChangeRoleDefaults'), { role: 'ClinicalResearchAssociate', variant: 'Variant-2' });
    expect(g.read(noor, ok.created[0]).title).toBe("Change a role's defaults: Clinical Research Associate to Clinical Research Associate who also runs Re-query");
  });
});
