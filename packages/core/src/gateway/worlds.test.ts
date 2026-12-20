// @vitest-environment node
import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ontologyFiles, PLATFORM_ONTOLOGY_DIR } from '../ontology/files';
import { NS } from '../ontology/ontology';
import { LIFE_SCIENCES, withSeed } from '../test/lifeSciences';
import type { SignIn } from './auth';
import { createGatewayServer, type HttpOptions } from './http';
import { fromTurtle } from './node';
import { Worlds } from './worlds';

// One gateway server, many worlds (platform spec 3.4, Many worlds; deployment.md, Worlds): each at its own address, and
// nothing in one reaches another.
vi.setConfig({ testTimeout: 60_000 });

/** The life sciences world as text, as a compiled world description will be, with an extra batch only it holds. */
const previewTurtle = () => [
  ...ontologyFiles([LIFE_SCIENCES.ontologyDir]).map((f) => readFileSync(f, 'utf8')),
  readFileSync(LIFE_SCIENCES.seedFile, 'utf8'),
  `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix lst: <${NS.lst}> . @prefix d: <${NS.d}> .
   d:B-PREVIEW a ls:Batch ; p:identifier "B-PREVIEW" ; ls:follows d:PR-1 ; ls:batchProduction lst:BatchProduction-complete ;
     ls:batchQuality lst:BatchQuality-pending ; ls:batchDeviationRisk lst:BatchDeviationRisk-low ; ls:lotNumber "PREVIEW-1" .`,
];

let close: (() => void) | undefined;
afterEach(() => close?.());

async function start(worlds: Worlds, options: HttpOptions = { developmentMode: true }) {
  const server = createGatewayServer(worlds, options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  close = () => server.close();
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
    fetch(`${origin}${path}`, { ...init, headers: { 'content-type': 'application/json', ...headers } }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

const elena = { 'x-tapestry-person': 'person-elena' };
const quarantine = { method: 'POST', body: JSON.stringify({ inputs: { reason: 'Deviation' } }) };

describe('the worlds a server serves', () => {
  it('are named as addresses can hold them, once each, and only preview worlds are stopped', () => {
    const worlds = new Worlds({ name: 'life-sciences', gateway: withSeed() });
    expect(() => worlds.serve('Claims', withSeed())).toThrow(/lowercase/);
    expect(() => worlds.serve('-claims', withSeed())).toThrow(/lowercase/);
    expect(() => worlds.serve('life-sciences', withSeed())).toThrow(/already served/);
    worlds.serve('claims-v1', fromTurtle(previewTurtle()), { preview: true });
    expect(worlds.names()).toEqual(['life-sciences', 'claims-v1']);
    expect(() => worlds.stop('life-sciences')).toThrow(/preview/);
    expect(worlds.stop('claims-v1')).toBe(true);
    expect(worlds.find('claims-v1')).toBeUndefined();
  });

  it('serve the main world at its own address and at the root, and each world apart from the others', async () => {
    const worlds = new Worlds({ name: 'life-sciences', gateway: withSeed() });
    worlds.serve('preview-1', fromTurtle(previewTurtle()), { preview: true });
    const api = await start(worlds);

    // The same main world, at both addresses.
    expect((await api('/worlds/life-sciences/api/objects/B-002/methods/QuarantineBatch', elena, quarantine)).status).toBe(201);
    expect((await api('/api/objects/B-002', elena)).body.state.Quality).toBe('quarantined');

    // The preview world started from the same seed, and saw nothing of that commit.
    expect((await api('/worlds/preview-1/api/objects/B-002', elena)).body.state.Quality).toBe('pending');
    expect((await api('/worlds/preview-1/api/commits', elena)).body).toEqual([]);

    // What the preview world holds, and what is done in it, never reaches the main world.
    expect((await api('/worlds/preview-1/api/objects/B-PREVIEW', elena)).status).toBe(200);
    expect((await api('/api/objects/B-PREVIEW', elena)).status).toBe(404);
    expect((await api('/worlds/preview-1/api/objects/B-PREVIEW/methods/QuarantineBatch', elena, quarantine)).status).toBe(201);
    expect((await api('/api/commits', elena)).body).toHaveLength(1);
    const found = (await api('/api/search?q=B-PREVIEW&understand=ontology', elena)).body as { results: { identifier: string }[] };
    expect(found.results.map((r) => r.identifier)).not.toContain('B-PREVIEW');
  });

  it('answer an unknown world, and one that does not admit the request, alike: not found', async () => {
    const worlds = new Worlds({ name: 'life-sciences', gateway: withSeed() });
    worlds.serve('closed', fromTurtle(previewTurtle()), { preview: true, admits: () => false });
    const api = await start(worlds);
    const unknown = await api('/worlds/nowhere/api/objects/B-002', elena);
    expect(unknown).toEqual({ status: 404, body: { reasons: ['Not found'] } });
    expect(await api('/worlds/closed/api/objects/B-002', elena)).toEqual(unknown);
    expect(await api('/worlds/closed/api/world')).toEqual(unknown);
    expect((await api('/worlds/', elena)).status).toBe(404);
  });

  it('let anyone a preview world admits act as any of its people, once signed in, and never as an outside agent', async () => {
    const account = { email: 'ava@example.org', name: 'Ava' };
    const signIn = { account: async (req: IncomingMessage) => (req.headers['x-test-session'] ? account : undefined) } as unknown as SignIn;
    const worlds = new Worlds({ name: 'life-sciences', gateway: withSeed() });
    worlds.serve('preview-1', fromTurtle(previewTurtle()), { preview: true });
    const api = await start(worlds, { developmentMode: false, signIn });
    const session = { 'x-test-session': '1' };

    expect((await api('/worlds/preview-1/api/objects/B-002', elena)).status).toBe(401);
    expect((await api('/worlds/preview-1/api/me', session)).body).toEqual({ mode: 'demo', account });
    expect((await api('/worlds/preview-1/api/dev/people', session)).status).toBe(200);
    expect((await api('/worlds/preview-1/api/objects/B-002', { ...session, ...elena })).status).toBe(200);
    // The main world is not a preview: the account must be a person in it.
    expect((await api('/api/objects/B-002', { ...session, ...elena })).status).toBe(403);
    expect((await api('/worlds/preview-1/api/objects/B-002', { authorization: 'Bearer some-token' })).status).toBe(401);
  });

  it('serve the page at a world’s own address', async () => {
    const worlds = new Worlds({ name: 'life-sciences', gateway: withSeed() });
    const server = createGatewayServer(worlds, { developmentMode: true, staticDir: PLATFORM_ONTOLOGY_DIR });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    close = () => server.close();
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    // The platform vocabulary's folder stands in for the built page here: a file by its path, under the world's address.
    const file = await fetch(`${origin}/worlds/life-sciences/platform.ttl`);
    expect(file.status).toBe(200);
    expect(await file.text()).toContain('p:identifier');
    expect((await fetch(`${origin}/worlds/nowhere/`)).status).toBe(404);
  });
});

describe('a world built from Turtle', () => {
  it('is read in its own namespace, starts with no commits, and refuses Turtle that does not parse', () => {
    const gateway = fromTurtle(previewTurtle());
    expect(gateway.world()).toEqual({ namespace: NS.ls, stateNamespace: NS.lst, brand: 'medidata' });
    expect(gateway.commits()).toEqual([]);
    expect(() => fromTurtle([`@prefix p: <${NS.p}> . <x:y> a p:ObjectType ; p:nonsense .`])).toThrow();
  });
});
