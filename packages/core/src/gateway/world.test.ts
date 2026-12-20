// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadOntology } from '../ontology/files';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { Gateway } from './gateway';
import { createGatewayServer } from './http';
import { Worlds } from './worlds';

// Short names are read in the served world's namespace, which its ontology declares (platform spec 3.1, Namespace).
vi.setConfig({ testTimeout: 60_000 });

const CLAIMS = 'https://example.org/claims#';
const CLAIM_STATES = 'https://example.org/claims/term#';
/** A world in another domain, declaring its namespaces as every world's ontology does. */
const claimsWorld = (declaration: string) =>
  `@prefix p: <${NS.p}> . @prefix owl: <${NS.owl}> . @prefix xsd: <${NS.xsd}> .
   <https://example.org/claims> a owl:Ontology ${declaration} .`;
const claims = (declaration: string) => new Gateway(loadOntology([claimsWorld(declaration)]));

let close: (() => void) | undefined;
afterEach(() => close?.());

describe('the served world', () => {
  it('is the life sciences world for the life sciences template', () => {
    expect(withSeed().world()).toEqual({ namespace: NS.ls, stateNamespace: NS.lst });
  });

  it('reads short names in whichever world is served, and full addresses as given', () => {
    const gateway = claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI ; p:stateNamespace "${CLAIM_STATES}"^^xsd:anyURI`);
    expect(gateway.world()).toEqual({ namespace: CLAIMS, stateNamespace: CLAIM_STATES });
    expect(gateway.term('Claim')).toBe(`${CLAIMS}Claim`);
    expect(gateway.stateTerm('ClaimStatus-open')).toBe(`${CLAIM_STATES}ClaimStatus-open`);
    expect(gateway.term(`${NS.p}ChangeSet`)).toBe(`${NS.p}ChangeSet`);
  });

  it('is shown in the look its own ontology carries, checked as it opens, and in the platform\'s own where it carries none (platform spec 3.1, Namespace)', () => {
    const look = `; p:productName "Claims Desk" ; p:brandColor "#0F766E"^^p:BrandColor ; p:typeface p:Typeface-redHat ; p:cornerRadius p:CornerRadius-round ;
      p:density p:Density-compact ; p:surfaces p:Surfaces-solid ; p:logo "<svg xmlns='http://www.w3.org/2000/svg'></svg>"^^p:SvgImage`;
    const world = new Worlds({ name: 'claims', gateway: claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI ${look}`) }).main;
    expect(world.look).toMatchObject({ productName: 'Claims Desk', logo: "<svg xmlns='http://www.w3.org/2000/svg'></svg>" });
    expect(world.look!.stylesheet).toContain('--pf-t--global--color--brand--200: #0f766e;');
    expect(world.look).not.toHaveProperty('darkLogo');
    expect(new Worlds({ name: 'claims', gateway: claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI`) }).main).not.toHaveProperty('look');
    // A look that does not pass is never served: the world does not open, naming each problem.
    const pale = look.replace('#0F766E', '#7FFFD4').replace("p:logo \"<svg", "p:darkLogo \"<svg onload='x()'");
    expect(() => new Worlds({ name: 'claims', gateway: claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI ${pale}`) })).toThrow(
      /The world claims's look is refused: Brand color: .*; Dark logo holds an event handler/,
    );
  });

  it('reads short state values in its namespace when it declares no other', () => {
    expect(claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI`).world()).toEqual({ namespace: CLAIMS, stateNamespace: CLAIMS });
  });

  it('cannot be addressed by short names when its ontology declares no namespace, or several', () => {
    expect(() => claims('').term('Claim')).toThrow(/exactly one namespace/);
    const two = new Gateway(
      loadOntology([
        claimsWorld(`; p:namespace "${CLAIMS}"^^xsd:anyURI`),
        `@prefix p: <${NS.p}> . @prefix owl: <${NS.owl}> . @prefix xsd: <${NS.xsd}> . <https://example.org/hiring> a owl:Ontology ; p:namespace "https://example.org/hiring#"^^xsd:anyURI .`,
      ]),
    );
    expect(() => two.term('Claim')).toThrow(/declares 2/);
    expect(two.term(`${CLAIMS}Claim`)).toBe(`${CLAIMS}Claim`);
  });

  it('is served over HTTP, before anyone signs in', async () => {
    const server = createGatewayServer(withSeed(), { developmentMode: false });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    close = () => server.close();
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/world`);
    expect(res.status).toBe(200);
    // Its own look, Medidata's (domain spec section 1): the product name and both logos; its stylesheet beside it.
    const world = (await res.json()) as { look: { productName: string; logo: string; darkLogo: string } };
    expect(world).toMatchObject({ namespace: NS.ls, stateNamespace: NS.lst, look: { productName: 'Medidata LS&H Ecosystem' } });
    expect(world.look.logo).toContain('<svg');
    expect(world.look.darkLogo).toMatch(/fill[=:]\s*"?#(FFFFFF|fff)\b/i);
    const css = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/look.css`);
    expect(await css.text()).toContain('--pf-t--global--color--brand--200: #007b5f;');
  });
});
