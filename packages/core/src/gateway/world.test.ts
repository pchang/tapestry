// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadOntology } from '../ontology/files';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { Gateway } from './gateway';
import { createGatewayServer } from './http';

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
    expect(withSeed().world()).toEqual({ namespace: NS.ls, stateNamespace: NS.lst, brand: 'medidata' });
  });

  it('reads short names in whichever world is served, and full addresses as given', () => {
    const gateway = claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI ; p:stateNamespace "${CLAIM_STATES}"^^xsd:anyURI`);
    expect(gateway.world()).toEqual({ namespace: CLAIMS, stateNamespace: CLAIM_STATES });
    expect(gateway.term('Claim')).toBe(`${CLAIMS}Claim`);
    expect(gateway.stateTerm('ClaimStatus-open')).toBe(`${CLAIM_STATES}ClaimStatus-open`);
    expect(gateway.term(`${NS.p}ChangeSet`)).toBe(`${NS.p}ChangeSet`);
  });

  it('names the brand its ontology names, and none where it names none (platform spec 3.1, Namespace)', () => {
    expect(claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI ; p:brand "tapestry"`).world()).toEqual({ namespace: CLAIMS, stateNamespace: CLAIMS, brand: 'tapestry' });
    expect(claims(`; p:namespace "${CLAIMS}"^^xsd:anyURI`).world()).not.toHaveProperty('brand');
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
    expect(await res.json()).toEqual({ namespace: NS.ls, stateNamespace: NS.lst, brand: 'medidata' });
  });
});
