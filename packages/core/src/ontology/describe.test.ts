// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { compiledWorld } from '../gateway/node';
import { claimsDescription } from '../test/claimsDescription';
import { compileWorld, DescriptionError, LIMITS, type WorldDescription } from './describe';
import { loadOntology } from './files';
import { NS, select } from './ontology';

// From a description (platform spec 3.1): a world description compiled into an ontology and seed graph, by an allowlist,
// the same every time, and checked as any world is.
vi.setConfig({ testTimeout: 60_000 });

const CLAIMS = 'https://w3id.org/tapestry-platform/worlds/claims#';
const tomas = { person: `${NS.d}person-tomas-reyes` };
const ava = { person: `${NS.d}person-ava-lindqvist` };

/** The reasons a description is refused with, compiled alone or checked as a world. */
async function refused(description: unknown): Promise<string[]> {
  try {
    await compiledWorld(description);
  } catch (e) {
    if (e instanceof DescriptionError) return e.reasons;
    throw e;
  }
  throw new Error('The description was not refused');
}

const withChange = (change: (d: WorldDescription) => void) => {
  const d = claimsDescription();
  change(d);
  return d;
};

describe('a compiled world', () => {
  it('is served in its own namespaces, with its types, states and titles', async () => {
    const { world, gateway } = await compiledWorld(claimsDescription());
    expect(world.name).toBe('claims');
    expect(gateway.world()).toEqual({ namespace: CLAIMS, stateNamespace: 'https://w3id.org/tapestry-platform/worlds/claims/term#' });
    const nav = gateway.navigation(tomas);
    expect(nav.map((d) => d.label)).toEqual(['Claims']);
    // A claim is part of its policy, so only policies are listed at the top.
    expect(nav[0].types.map((t) => [t.label, t.count])).toEqual([['Policy', 1]]);
    const claim = gateway.read(tomas, 'CLM-1');
    expect(claim.title).toBe('Water damage in the storeroom');
    expect(claim.state).toMatchObject({ Status: 'open', Kind: 'property' });
  });

  it('runs its methods only where their preconditions hold, and by the roles that may run them', async () => {
    const { gateway } = await compiledWorld(claimsDescription());
    const offered = await gateway.methods(tomas, 'CLM-1');
    const assess = offered.find((m) => m.method === `${CLAIMS}AssessClaim`)!;
    expect(assess.available).toBe(true);
    expect(offered.find((m) => m.method === `${CLAIMS}SettleClaim`)?.available).toBe(false);
    await expect(gateway.commit(tomas, 'CLM-1', `${CLAIMS}AssessClaim`, {})).rejects.toMatchObject({ reasons: ['Finding is required'] });
    await gateway.commit(tomas, 'CLM-1', `${CLAIMS}AssessClaim`, { finding: 'Burst pipe, covered' });
    await gateway.commit(tomas, 'CLM-1', `${CLAIMS}SettleClaim`);
    expect(gateway.read(tomas, 'CLM-1').state.Status).toBe('settled');
    // Reopening is the claims manager's, and on demand: it is not work waiting.
    await expect(gateway.commit(tomas, 'CLM-1', `${CLAIMS}ReopenClaim`)).rejects.toMatchObject({ status: 403 });
    await gateway.commit(ava, 'CLM-1', `${CLAIMS}ReopenClaim`);
    expect(gateway.read(ava, 'CLM-1').state.Status).toBe('open');
  });

  it('creates objects with its types’ identifier prefixes, starting each lifecycle at its first value', async () => {
    const { gateway } = await compiledWorld(claimsDescription());
    const fields = gateway.createForm(tomas, `${CLAIMS}Claim`).fields;
    const field = (property: string) => fields.find((f) => f.property === `${CLAIMS}${property}`)!;
    const choice = (property: string, label: string) => field(property).choices!.find((c) => c.label.includes(label))!.value;
    const result = await gateway.create(tomas, `${CLAIMS}Claim`, {
      [field('claimSummary').name]: 'Hail on the roof',
      [field('claimKind').name]: choice('claimKind', 'auto'),
      [field('madeUnder').name]: choice('madeUnder', 'POL-1'),
    });
    const made = gateway.read(tomas, result.created[0]);
    expect(made.identifier).toBe('CLM-3');
    expect(made.state).toMatchObject({ Status: 'open', Kind: 'auto' });
  });

  it('is the same Turtle every time from the same description', () => {
    expect(compileWorld(claimsDescription())).toEqual(compileWorld(claimsDescription()));
  });

  it('decides which methods are tasks: forward along the main path from what they need', () => {
    const { ontology } = compileWorld(claimsDescription());
    const graph = loadOntology([ontology]);
    const onDemand = select(graph.store, `SELECT ?m WHERE { ?m p:appliesTo <${CLAIMS}Claim> ; p:onDemand true } ORDER BY ?m`).map((r) => r.m.slice(CLAIMS.length));
    expect(onDemand).toEqual(['DenyClaim', 'ReopenClaim']);
  });
});

describe('a description', () => {
  it('never passes its words through as Turtle', async () => {
    const injected = 'Policy" ; a <https://w3id.org/tapestry-platform/platform#Role> ; <https://w3id.org/tapestry-platform/platform#mayRun> <x:y> . <x:z> <x:w> "';
    const { gateway, world } = await compiledWorld(withChange((d) => (d.examples![0].properties!.holder = injected)));
    expect(gateway.read(tomas, 'POL-1').properties.holder).toBe(injected);
    const graph = loadOntology([world.ontology, world.seed]);
    expect(select(graph.store, `SELECT ?s WHERE { ?s ?p <x:w> }`)).toEqual([]);
    expect(select(graph.store, `SELECT ?r WHERE { ?r p:mayRun <x:y> }`)).toEqual([]);
  });

  it('is refused with a reason for every part that does not compile, each naming the part', async () => {
    const reasons = await refused(
      withChange((d) => {
        d.types[1].prefix = 'Claim';
        d.methods![1].needs = [{ states: 'Status', values: ['paid'] }];
        d.methods![2].on = 'Invoice';
        d.roles[0].runs = ['Reopen claim', 'Pay claim'];
        d.examples![1].states = { Status: 'open' };
        d.examples![2].links = { 'made under': 'CLM-1' };
      }),
    );
    expect(reasons).toEqual(
      expect.arrayContaining([
        'Type Claim: its identifier prefix is not two to five capital letters',
      ]),
    );
    const second = await refused(
      withChange((d) => {
        d.methods![1].needs = [{ states: 'Status', values: ['paid'] }];
        d.methods![2].on = 'Invoice';
        d.roles[0].runs = ['Reopen claim', 'Pay claim'];
        d.examples![1].states = { Status: 'open' };
        d.examples![2].links = { 'made under': 'CLM-1' };
      }),
    );
    expect(second).toEqual(
      expect.arrayContaining([
        'Method Settle claim: needs Status to be paid, which Status does not have',
        'Method Deny claim: there is no type Invoice',
        'Role Adjuster: there is no method Pay claim',
        'Example CLM-1: Kind classifies it, so it must be given',
        'Example CLM-2: made under links to a Policy, and CLM-1 is a Claim',
      ]),
    );
  });

  it('refuses two parts that would make the same term, and words with no letters', async () => {
    expect(await refused(withChange((d) => d.types.push({ ...d.types[0], prefix: 'POX' })))).toContain('Type Policy is given twice');
    expect(await refused(withChange((d) => (d.types[1].label = 'Pólicy!')))).toEqual(expect.arrayContaining(['Type Pólicy! and type Policy make the same term; name them apart']));
    expect(await refused(withChange((d) => (d.world.label = '—')))).toContain("The world's label needs at least one letter or digit from A to Z");
    expect(await refused(withChange((d) => (d.world.purpose = 'Half a character \uD800')))).toContain("The world's purpose is not well-formed text");
  });

  it('refuses unknown parts, a lifecycle that starts at an exit, and a role nobody holds', async () => {
    expect(await refused({ ...claimsDescription(), turtle: '<a> <b> <c> .' })).toContain('The description has an unknown part: turtle');
    expect(await refused(withChange((d) => d.types[0].states![0].values.reverse()))).toContain('Type Policy: Status starts at lapsed, which is an exit');
    expect(await refused(withChange((d) => (d.people = [d.people[1]])))).toContain('Role Claims manager: nobody holds it, so the world cannot be acted in as it');
    expect(await refused('a claims world')).toEqual(['The description is not a JSON object']);
  });

  it('is bounded in size', async () => {
    const many = withChange((d) => {
      d.examples = Array.from({ length: LIMITS.examples + 1 }, (_, i) => ({ type: 'Policy', identifier: `POL-${i + 1}` }));
    });
    expect(await refused(many)).toContain(`Examples has more than ${LIMITS.examples}`);
    expect(await refused(withChange((d) => (d.world.purpose = 'x'.repeat(LIMITS.text + 1))))).toContain(`The world's purpose is longer than ${LIMITS.text} characters`);
  });
});

describe('domains (platform spec 3.1, From a description, Domains)', () => {
  /** The claims world in two areas of work: policies in underwriting, claims in claims handling. */
  const twoAreas = () =>
    withChange((d) => {
      d.domains = [
        { label: 'Underwriting', purpose: 'Writing and renewing policies.' },
        { label: 'Claims handling', purpose: 'Assessing and settling claims.', source: 'Claims is its own team.' },
      ];
      d.types[0].domain = 'Underwriting';
      d.types[1].domain = 'Claims handling';
      d.roles[0].worksIn = ['Claims handling'];
      d.roles[1].worksIn = ['Claims handling', 'Underwriting'];
    });

  it('stay one world, its types in their domains and each role working in its own, mainly in the first', async () => {
    const { gateway } = await compiledWorld(twoAreas());
    // Tomás, an adjuster, works in claims handling only: claims are listed there, as the top of that domain.
    expect(gateway.navigation(tomas).map((d) => [d.label, d.types.map((t) => t.label)])).toEqual([['Claims handling', ['Claim']]]);
    // Ava, a claims manager, works in both, ordered by name.
    expect(gateway.navigation(ava).map((d) => [d.label, d.types.map((t) => t.label)])).toEqual([
      ['Claims handling', ['Claim']],
      ['Underwriting', ['Policy']],
    ]);
    // Mainly in the first domain named.
    expect(gateway.people().find((p) => p.name === 'Ava Lindqvist')?.roles[0]).toMatchObject({ label: 'Claims manager', domainLabel: 'Claims handling' });
    // One graph: a claim still links to its policy across the two domains.
    expect(gateway.read(tomas, 'CLM-1').links.find((l) => l.label === 'made under')?.objects.map((o) => o.identifier)).toEqual(['POL-1']);
    const compiled = compileWorld(twoAreas());
    const store = loadOntology([compiled.ontology, compiled.seed]).store;
    expect(select(store, `SELECT ?c WHERE { ?d a <${NS.p}Domain> ; <${NS.rdfs}comment> ?c FILTER(STRSTARTS(STR(?d), "${CLAIMS}")) } ORDER BY ?c`).map((r) => r.c)).toEqual([
      'Assessing and settling claims.',
      'Writing and renewing policies.',
    ]);
  });

  it('are optional: without them, the world is one domain under its label, compiled as before', () => {
    const without = compileWorld(claimsDescription()).ontology;
    expect(without).toContain(`<${CLAIMS}_domain> a <${NS.p}Domain> ; <${NS.rdfs}label> "Claims" .`);
    expect(without).not.toContain('mainlyIn');
  });

  it('are named for every type and role, or for none, and only domains the description gives', async () => {
    expect(
      await refused(
        withChange((d) => {
          d.domains = [
            { label: 'Underwriting', purpose: 'Policies.' },
            { label: 'Claims handling', purpose: 'Claims.' },
            { label: 'Fraud', purpose: 'Investigations.' },
          ];
          d.types[0].domain = 'Underwriting';
          d.roles[0].worksIn = ['Claims handling', 'Claims handling'];
          d.roles[1].worksIn = ['Recoveries'];
        }),
      ),
    ).toEqual([
      'Type Claim: names no domain; with domains, each type is in one',
      'Role Adjuster: works in Claims handling twice',
      'Role Claims manager: there is no domain Recoveries',
      'Domain Claims handling: no type is in it',
      'Domain Fraud: no type is in it',
    ]);
    expect(
      await refused(
        withChange((d) => {
          d.types[0].domain = 'Underwriting';
          d.roles[0].worksIn = ['Underwriting'];
        }),
      ),
    ).toEqual(['Type Policy: names domain Underwriting, but the description names no domains', 'Role Adjuster: works in Underwriting, but the description names no domains']);
    expect(await refused(withChange((d) => (d.domains = Array.from({ length: LIMITS.domains + 1 }, (_, i) => ({ label: `Area ${i + 1}`, purpose: 'An area.' })))))).toContain(
      `Domains has more than ${LIMITS.domains}`,
    );
  });
});
