// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { heldOn, matchRoles, matchWithin, permissionTokens, permissionsFrom, rolePermissions, startingPermissions, type Permissions } from '../ontology/holdings';
import { Gateway, GatewayError } from './gateway';
import { withSeed } from '../test/lifeSciences';

// From permissions to roles (platform spec 3.3, Both directions). Journey J11 (domain spec section 10).
vi.setConfig({ testTimeout: 120_000 });

const d = (n: string) => `${NS.d}${n}`;
const ls = (n: string) => `${NS.ls}${n}`;
const p = (n: string) => `${NS.p}${n}`;
const kai = { person: d('person-kai') };
const amara = { person: d('person-amara') };
const HANA = d('person-hana');
const TODAY = '2026-12-13';
const clock = () => new Date(`${TODAY}T10:00:00Z`);
const CRA = ls('ClinicalResearchAssociate');
const WRITER = ls('MedicalWriter');
const REQUERY = `mayRun@${ls('Requery')}`;
const ENTER = p('EnterPermissions');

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

/** A role's permissions as tokens, in the layers a match offers. */
const tokensOf = (g: Gateway, role: string) => [...permissionTokens(rolePermissions(storeOf(g), role))];
const given = (tokens: string[]): Permissions => permissionsFrom(tokens);

/** What the match proposed: each proposal's role or variant, difference and status, by identifier. */
const proposals = (g: Gateway, match: string) =>
  select(storeOf(g), `SELECT ?id ?held ?n ?status WHERE { ?x p:proposalOf ?m ; ls:identifier ?id ; p:proposes ?held ; p:proposalDifference ?n ; p:proposalStatus ?status .
      ?m ls:identifier "${match}" } ORDER BY ?id`).map((r) => ({ id: r.id, held: r.held, difference: Number(r.n), status: r.status.split('-').pop() }));

const matchOf = (g: Gateway, match: string) =>
  select(storeOf(g), `SELECT ?status ?n ?closest ?given WHERE { ?m ls:identifier "${match}" ; p:matchStatus ?status OPTIONAL { ?m p:matchDifference ?n } OPTIONAL { ?m p:closestRole ?closest }
      OPTIONAL { ?m p:permissionsGiven ?given } }`).map((r) => ({ status: r.status.split('-').pop(), difference: r.n === undefined ? undefined : Number(r.n), closest: r.closest, given: Number(r.given) }))[0];

/** Kai makes a role match for a person, and returns its identifier. */
async function newMatch(g: Gateway, person = HANA) {
  const created = await g.create(kai, p('RoleMatch'), { matchFor: person, matchReason: 'Joins as a monitor from the CRO' });
  return select(storeOf(g), `SELECT ?id WHERE { <${created.created[0]}> ls:identifier ?id }`)[0].id;
}

describe('closeness', () => {
  it('reads the template’s number', () => {
    expect(matchWithin(storeOf(withSeed([], { now: clock })))).toBe(6);
  });

  it('matches each role for people to itself, with no difference', () => {
    const g = withSeed([], { now: clock });
    const roles = select(storeOf(g), `SELECT ?r WHERE { ?r a p:Role FILTER NOT EXISTS { ?r p:forAgents true } } ORDER BY ?r`).map((r) => r.r);
    expect(roles.length).toBeGreaterThan(10);
    for (const role of roles) {
      const plan = matchRoles(storeOf(g), given(tokensOf(g, role)))!;
      expect(plan.proposals.map((x) => [x.role, x.difference])).toEqual([[role, 0]]);
    }
  });

  it('counts a permission that touches personal data twice', () => {
    const g = withSeed([], { now: clock });
    const store = storeOf(g);
    // Re-query runs on data queries, which hold personal data; creating a study concept touches none.
    const requery = matchRoles(store, given([...tokensOf(g, CRA), REQUERY]))!;
    expect(requery.proposals).toHaveLength(1);
    expect(requery.proposals[0].role).toBe(CRA);
    expect([...requery.proposals[0].adds.run]).toEqual([ls('Requery')]);
    expect(requery.difference).toBe(2);
    const concept = matchRoles(store, given([...tokensOf(g, CRA), `mayCreate@${ls('StudyConcept')}`]))!;
    expect(concept.proposals[0].role).toBe(CRA);
    expect(concept.difference).toBe(1);
  });

  it('proposes a second role only while it makes the difference smaller', () => {
    const g = withSeed([], { now: clock });
    const both = matchRoles(storeOf(g), given([...new Set([...tokensOf(g, CRA), ...tokensOf(g, WRITER)])]))!;
    expect(both.proposals.map((x) => [x.role, x.difference]).sort()).toEqual([[CRA, 0], [WRITER, 0]].sort());
    expect(both.difference).toBe(0);
    // One permission more than the monitor's is a variant, not a second role.
    const one = matchRoles(storeOf(g), given([...tokensOf(g, CRA), REQUERY]))!;
    expect(one.proposals).toHaveLength(1);
  });

  it('finds the closest role even when it is far', () => {
    const g = withSeed([], { now: clock });
    const plan = matchRoles(storeOf(g), startingPermissions(storeOf(g)))!;
    expect(plan.closest.difference).toBeGreaterThan(6);
    expect(plan.difference).toBeLessThanOrEqual(plan.closest.difference);
  });
});

describe('J11: a role match, granted', () => {
  it('starts the form from every type that holds no personal data', async () => {
    const g = withSeed([], { now: clock });
    const match = await newMatch(g);
    expect(matchOf(g, match)).toMatchObject({ status: 'waiting' });
    const input = (await g.compose(kai, match, ENTER)).inputs.find((i) => i.name === 'permissions')!;
    expect(input.permissions).toBe(true);
    const start = input.default!.split(' ');
    expect(start.length).toBe(startingPermissions(storeOf(g)).access.size);
    expect(start.every((t) => t.startsWith('mayAccess@'))).toBe(true);
    expect(start).not.toContain(`mayAccess@${ls('Patient')}`);
    expect(input.choices!.some((c) => c.value === `mayAccess@${ls('Patient')}`)).toBe(true);
  });

  it('proposes the monitors’ existing variant, which waits for a second Access Steward once granted', async () => {
    const g = withSeed([], { now: clock });
    const match = await newMatch(g);
    const variants = select(storeOf(g), `SELECT ?v WHERE { ?v a p:Variant }`).length;
    const entered = await g.commit(kai, match, ENTER, { permissions: [...tokensOf(g, CRA), REQUERY].join(' ') });
    expect(select(storeOf(g), `SELECT ?v WHERE { ?v a p:Variant }`).length).toBe(variants);
    expect(entered.created).toHaveLength(1);
    expect(matchOf(g, match)).toEqual({ status: 'matched', difference: 2, closest: CRA, given: tokensOf(g, CRA).length + 1 });
    const [proposal] = proposals(g, match);
    expect(proposal).toMatchObject({ held: d('variant-cra-requery'), difference: 2, status: 'proposed' });

    expect(await reasons(g.commit(kai, match, ENTER, { permissions: tokensOf(g, CRA).join(' ') }))).toContain('Holdings were already proposed');

    const granted = await g.commit(kai, proposal.id, p('GrantProposal'), { from: TODAY, reason: 'Monitors VELOCITY-3 sites for the CRO' });
    const holding = granted.created[0];
    expect(proposals(g, match)[0].status).toBe('granted');
    const row = select(storeOf(g), `SELECT ?status ?by ?from ?why WHERE { <${holding}> p:holdingStatus ?status ; p:grantedBy ?by ; p:heldFrom ?from ; p:grantReason ?why ; p:holder <${HANA}> }`)[0];
    expect(row).toEqual({ status: p('HoldingStatus-proposed'), by: kai.person, from: TODAY, why: 'Monitors VELOCITY-3 sites for the CRO' });
    expect(heldOn(storeOf(g), HANA, TODAY)).toEqual([]);

    await g.commit(amara, holding, p('ApproveHolding'));
    expect(heldOn(storeOf(g), HANA, TODAY)).toEqual([d('variant-cra-requery')]);
  });

  it('makes the variant when none has that difference, and refuses a role the person already holds', async () => {
    const g = withSeed([], { now: clock });
    const first = await newMatch(g);
    await g.commit(kai, first, ENTER, { permissions: tokensOf(g, CRA).join(' ') });
    const [plain] = proposals(g, first);
    expect(plain).toMatchObject({ held: CRA, difference: 0 });
    await g.commit(kai, plain.id, p('GrantProposal'), { from: TODAY, reason: 'Monitors sites' });

    const second = await newMatch(g);
    const entered = await g.commit(kai, second, ENTER, { permissions: [...tokensOf(g, CRA), `mayCreate@${ls('StudyConcept')}`].join(' ') });
    const [proposal] = proposals(g, second);
    expect(entered.created).toHaveLength(2);
    expect(entered.created[1]).toBe(proposal.held);
    expect(select(storeOf(g), `SELECT ?r WHERE { <${proposal.held}> a p:Variant ; p:variantOf ?r }`)[0]?.r).toBe(CRA);
    expect(proposal.difference).toBe(1);
    expect(await reasons(g.commit(kai, proposal.id, p('GrantProposal'), { from: TODAY, reason: 'Also drafts concepts' }))).toContain('a person holds a role at most once');

    await g.commit(kai, proposal.id, p('SetAsideProposal'), { reason: 'She holds the role already' });
    expect(proposals(g, second)[0].status).toBe('setAside');
    expect(await reasons(g.commit(kai, proposal.id, p('SetAsideProposal'), { reason: 'Again' }))).toContain('already granted or set aside');
  });

  it('proposes nothing when no role is close enough, and may be entered again', async () => {
    const g = withSeed([], { now: clock });
    const match = await newMatch(g);
    const start = permissionTokens(startingPermissions(storeOf(g)));
    const entered = await g.commit(kai, match, ENTER, { permissions: [...start, `mayAccess@${ls('Patient')}`].join(' ') });
    expect(entered.created).toEqual([]);
    const result = matchOf(g, match);
    expect(result.status).toBe('tooFar');
    expect(result.difference).toBeGreaterThan(6);
    expect(result.closest).toBeDefined();
    expect(proposals(g, match)).toEqual([]);

    await g.commit(kai, match, ENTER, { permissions: tokensOf(g, CRA).join(' ') });
    expect(matchOf(g, match)).toMatchObject({ status: 'matched', difference: 0, closest: CRA });
  });

  it('refuses permissions that are not consistent', async () => {
    const g = withSeed([], { now: clock });
    const match = await newMatch(g);
    const start = permissionTokens(startingPermissions(storeOf(g)));
    expect(await reasons(g.commit(kai, match, ENTER, { permissions: [...start, REQUERY].join(' ') }))).toContain('reaches no type it applies to');
    expect(await reasons(g.commit(kai, match, ENTER, { permissions: 'mayRun@nowhere' }))).toContain('is not offered');
  });

  it('lets nobody grant their own', async () => {
    const g = withSeed([], { now: clock });
    const match = await newMatch(g, kai.person);
    await g.commit(kai, match, ENTER, { permissions: tokensOf(g, CRA).join(' ') });
    const [proposal] = proposals(g, match);
    expect(await reasons(g.commit(kai, proposal.id, p('GrantProposal'), { from: TODAY, reason: 'Monitors sites' }))).toContain('Nobody grants a holding of their own');
  });
});
