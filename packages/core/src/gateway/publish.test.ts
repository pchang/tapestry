// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { stylesheetOf, type Look } from '../design/look';
import { compileWorld } from '../ontology/describe';
import { loadOntology } from '../ontology/files';
import { claimsDescription } from '../test/claimsDescription';
import { Gateway } from './gateway';
import { githubRepository, PublishError } from './github';
import { openPackage, packageSettings } from './node';
import { buildWorldPackage, lookTurtle, PackageError, readWorldPackage, RUNTIME_VERSION, sameRuntime } from './worldPackage';

// Publishing a world (platform spec 3.4; deployment spec 4): the package a world is published as, read back to serve it,
// and the commit that puts it in the publishing repository.

const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><rect width="40" height="10" fill="#0f766e"/></svg>';
const look: Look = { productName: 'Acme "Claims"', logo: LOGO, brandColor: '#0f766e', typeface: 'redHat', cornerRadius: 'round', density: 'roomy', surfaces: 'solid' };
const packageOf = (over: Partial<Parameters<typeof buildWorldPackage>[0]> = {}) => {
  const description = claimsDescription();
  return buildWorldPackage({ object: 'PRJ-1', description, world: compileWorld(description), look, builtFrom: ['WMV-1', 'DSV-1'], publishedAt: new Date('2026-12-20T10:00:00Z'), settings: ['sign-in'], ...over });
};

describe('a world package', () => {
  it('holds the description, the compiled ontology carrying its look, the seed, the stylesheet made now and a manifest', () => {
    const files = packageOf();
    expect(Object.keys(files).sort()).toEqual(['look.css', 'manifest.json', 'ontology.ttl', 'seed.ttl', 'world.json']);
    expect(JSON.parse(files['world.json'])).toEqual(claimsDescription());
    expect(files['look.css']).toBe(stylesheetOf(look));
    const manifest = JSON.parse(files['manifest.json']);
    expect(manifest).toMatchObject({ format: 1, runtime: RUNTIME_VERSION, world: { name: 'claims', label: 'Claims' }, object: 'PRJ-1', builtFrom: ['WMV-1', 'DSV-1'], publishedAt: '2026-12-20T10:00:00.000Z', settings: ['sign-in'] });
    expect(Object.keys(manifest.files)).toEqual(['look.css', 'ontology.ttl', 'seed.ttl', 'world.json']);
    // The look is the world's own once it is loaded, as any world's is (platform spec 3.1, Namespace).
    const g = new Gateway(loadOntology([files['ontology.ttl'], files['seed.ttl']]));
    expect(g.ownLook()).toEqual(look);
  });

  it('has no stylesheet without a look, and refuses a look that does not pass', () => {
    expect(Object.keys(packageOf({ look: undefined })).sort()).toEqual(['manifest.json', 'ontology.ttl', 'seed.ttl', 'world.json']);
    expect(() => packageOf({ look: { ...look, brandColor: '#FFD700' } })).toThrow(/too light/);
  });

  it('writes a look as Turtle with every value escaped', () => {
    const turtle = lookTurtle('https://example.org/w', { ...look, productName: 'A "quoted"\nname' });
    expect(turtle).toContain('"A \\"quoted\\"\\nname"');
    expect(() => loadOntology([turtle])).not.toThrow();
  });

  it('is read back as it was, and refused when a file is missing, changed, or of another format or runtime', () => {
    const files = packageOf();
    const read = (over: Record<string, string | undefined> = {}) => (name: string) => (name in over ? over[name] : files[name]);
    const pkg = readWorldPackage(read());
    expect(pkg.ontology).toBe(files['ontology.ttl']);
    expect(pkg.stylesheet).toBe(files['look.css']);

    const reasons = (over: Record<string, string | undefined>, runtime?: string) => {
      try {
        readWorldPackage(read(over), runtime);
      } catch (e) {
        if (e instanceof PackageError) return e.reasons;
        throw e;
      }
      return [];
    };
    expect(reasons({ 'seed.ttl': undefined })).toEqual(['seed.ttl is missing']);
    expect(reasons({ 'ontology.ttl': `${files['ontology.ttl']}\n# changed` })).toEqual(['ontology.ttl does not match its digest in the manifest']);
    expect(reasons({ 'manifest.json': undefined })).toEqual(['It has no manifest.json']);
    const manifest = JSON.parse(files['manifest.json']);
    expect(reasons({ 'manifest.json': JSON.stringify({ ...manifest, format: 2 }) })).toEqual(['It is in package format 2; this runtime reads format 1']);
    expect(reasons({}, '0.2.0')).toEqual([`It was built for runtime ${RUNTIME_VERSION}; this runtime is 0.2.0`]);
    expect(reasons({ 'manifest.json': JSON.stringify({ ...manifest, files: { ...manifest.files, '../secret': 'x' } }) })).toEqual(['Its manifest lists ../secret, which is not a package file']);
  });

  it('is served by the same major version of the runtime, and before 1.0 by the same minor', () => {
    expect(sameRuntime('0.1.0', '0.1.4')).toBe(true);
    expect(sameRuntime('0.1.0', '0.2.0')).toBe(false);
    expect(sameRuntime('1.2.0', '1.5.1')).toBe(true);
    expect(sameRuntime('1.2.0', '2.0.0')).toBe(false);
    expect(sameRuntime('one', '0.1.0')).toBe(false);
  });

  it('names the runtime version the repository is released as', () => {
    const root = JSON.parse(readFileSync(join(__dirname, '../../../../package.json'), 'utf8')) as { version: string };
    expect(RUNTIME_VERSION).toBe(root.version);
  });

  it('expects sign-in, and a model only where its methods draft or ask', () => {
    expect(packageSettings(compileWorld(claimsDescription()))).toEqual(['sign-in']);
  });
});

describe('launching a package', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });
  const written = (files: Record<string, string>) => {
    dir = mkdtempSync(join(tmpdir(), 'tapestry-package-'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
  };

  it('serves the world in the look it was published in, its stylesheet as it was made, with its own journal', () => {
    const folder = written(packageOf());
    const { gateway, manifest, look: served } = openPackage(folder, join(folder, 'var', 'journal.jsonl'));
    expect(manifest.object).toBe('PRJ-1');
    expect(served).toEqual({ productName: look.productName, logo: LOGO, stylesheet: stylesheetOf(look) });
    expect(gateway.world().namespace).toBe(compileWorld(claimsDescription()).namespace);
    expect(readFileSync(join(folder, 'var', 'journal.jsonl'), 'utf8')).toContain('"genesis"');
  });

  it('refuses to start on a package whose files do not match, naming why', () => {
    const files = packageOf();
    const folder = written({ ...files, 'seed.ttl': `${files['seed.ttl']}\n# edited by hand` });
    expect(() => openPackage(folder, join(folder, 'journal.jsonl'))).toThrow(/seed\.ttl does not match its digest/);
  });
});

/**
 * GitHub's Git data API in memory, as much of it as a publish uses: the repository, one branch, trees as files by path,
 * and commits. `moveBefore` moves the branch before the next n branch updates, as another commit landing would.
 */
function fakeGithub(options: { push?: boolean; branch?: string; status?: number; moveBefore?: number } = {}) {
  const trees = new Map<string, Record<string, string>>();
  const commits = new Map<string, { tree: string; parents: string[]; message: string }>();
  let n = 0;
  const id = (prefix: string) => `${prefix}${++n}`;
  trees.set('t0', { 'README.md': 'Published worlds.', 'PRJ-2/world.json': '{}' });
  commits.set('c0', { tree: 't0', parents: [], message: 'First' });
  const branch = options.branch ?? 'main';
  let head = 'c0';
  let moves = options.moveBefore ?? 0;
  const requests: { method: string; path: string; body?: unknown }[] = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = url.pathname.replace('/repos/acme/published', '');
    requests.push({ method, path, ...(body ? { body } : {}) });
    if (new Headers(init?.headers).get('authorization') !== 'Bearer secret-token') return json(401, { message: 'Bad credentials' });
    if (options.status) return json(options.status, { message: 'Not Found' });
    if (method === 'GET' && path === '') return json(200, { default_branch: branch, permissions: { push: options.push ?? true } });
    if (method === 'GET' && path === `/git/ref/heads/${branch}`) return json(200, { object: { sha: head } });
    if (method === 'GET' && path.startsWith('/git/ref/heads/')) return json(404, { message: 'Not Found' });
    if (method === 'GET' && path.startsWith('/git/commits/')) return json(200, { tree: { sha: commits.get(path.split('/').pop()!)!.tree } });
    if (method === 'POST' && path === '/git/trees') {
      const files: Record<string, string> = body.base_tree ? { ...trees.get(body.base_tree)! } : {};
      for (const e of body.tree as { path: string; type: string; sha?: string; content?: string }[]) {
        if (e.type === 'blob') files[e.path] = e.content!;
        else {
          for (const k of Object.keys(files)) if (k.startsWith(`${e.path}/`)) delete files[k];
          for (const [k, v] of Object.entries(trees.get(e.sha!)!)) files[`${e.path}/${k}`] = v;
        }
      }
      const sha = id('t');
      trees.set(sha, files);
      return json(201, { sha });
    }
    if (method === 'POST' && path === '/git/commits') {
      const sha = id('c');
      commits.set(sha, { tree: body.tree, parents: body.parents, message: body.message });
      return json(201, { sha, html_url: `https://github.com/acme/published/commit/${sha}` });
    }
    if (method === 'PATCH' && path === `/git/refs/heads/${branch}`) {
      if (moves > 0) {
        moves--;
        const other = id('c');
        commits.set(other, { tree: commits.get(head)!.tree, parents: [head], message: 'Someone else' });
        head = other;
      }
      if (body.force !== false) return json(400, { message: 'Publishes are never forced' });
      if (!commits.get(body.sha)!.parents.includes(head)) return json(422, { message: 'Update is not a fast forward' });
      head = body.sha;
      return json(200, { object: { sha: head } });
    }
    return json(404, { message: `No route ${method} ${path}` });
  }) as typeof fetch;

  return { fetch: fetcher, requests, files: () => trees.get(commits.get(head)!.tree)!, head: () => commits.get(head)!, commits };
}

describe('the publishing repository', () => {
  const open = (github: ReturnType<typeof fakeGithub>, over: Partial<Parameters<typeof githubRepository>[0]> = {}) =>
    githubRepository({ repository: 'acme/published', token: 'secret-token', api: 'https://api.example.test', fetch: github.fetch, ...over });
  const refusal = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (e) {
      if (e instanceof PublishError) return e.reasons;
      throw e;
    }
    throw new Error('Expected a refusal');
  };

  it('commits the files into the folder, replacing what was there and touching nothing else, on the default branch', async () => {
    const github = fakeGithub();
    const repo = await open(github);
    expect(repo.branch).toBe('main');
    const first = await repo.commit('PRJ-1', { 'world.json': '{"a":1}', 'old.txt': 'gone next time' }, 'Publish PRJ-1');
    expect(first.id).toMatch(/^c\d+$/);
    expect(first.url).toBe(`https://github.com/acme/published/commit/${first.id}`);
    expect(github.files()['PRJ-1/old.txt']).toBe('gone next time');
    await repo.commit('PRJ-1', { 'world.json': '{"a":2}' }, 'Publish PRJ-1 again\n\nWhy: a change.');
    expect(github.files()).toEqual({ 'README.md': 'Published worlds.', 'PRJ-2/world.json': '{}', 'PRJ-1/world.json': '{"a":2}' });
    expect(github.head().message).toBe('Publish PRJ-1 again\n\nWhy: a change.');
    expect(github.requests.filter((r) => r.method === 'PATCH').every((r) => (r.body as { force: boolean }).force === false)).toBe(true);
  });

  it('makes the commit again once on the branch as it is now when the branch moved, and otherwise refuses', async () => {
    const once = fakeGithub({ moveBefore: 1 });
    await (await open(once)).commit('PRJ-1', { 'world.json': '{}' }, 'Publish');
    expect(once.head().message).toBe('Publish');
    expect(once.head().parents).toHaveLength(1);
    expect(once.commits.get(once.head().parents[0])!.message).toBe('Someone else');

    const twice = fakeGithub({ moveBefore: 2 });
    expect(await refusal((await open(twice)).commit('PRJ-1', { 'world.json': '{}' }, 'Publish'))).toEqual(['The branch main kept moving while the commit was made; publish again']);
    expect(twice.head().message).toBe('Someone else');
  });

  it('refuses at start, naming which, a setting that does not reach the repository', async () => {
    expect(await refusal(open(fakeGithub(), { repository: 'not a repository' }))).toEqual(['The publishing repository must be given as owner/name: not a repository is not']);
    expect(await refusal(open(fakeGithub(), { token: 'wrong' }))).toEqual(['The token cannot reach the publishing repository acme/published']);
    expect(await refusal(open(fakeGithub({ status: 404 })))).toEqual(['The token cannot reach the publishing repository acme/published']);
    expect(await refusal(open(fakeGithub({ push: false })))).toEqual(['The token may not write the publishing repository acme/published']);
    expect(await refusal(open(fakeGithub(), { branch: 'release' }))).toEqual(['The publishing repository acme/published has no branch release with a commit on it']);
  });

  it('never writes outside a folder named as an identifier is', async () => {
    const repo = await open(fakeGithub());
    expect(await refusal(repo.commit('../PRJ-1', { 'world.json': '{}' }, 'Publish'))).toEqual(['../PRJ-1 cannot name a folder in the publishing repository']);
    expect(await refusal(repo.commit('PRJ-1', { 'a/b.json': '{}' }, 'Publish'))).toEqual(['a/b.json cannot name a file in the publishing repository']);
  });
});
