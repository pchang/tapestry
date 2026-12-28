// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { createGatewayServer } from './http';

// Each request runs the gateway on the whole seed graph; under a parallel run, the default five seconds is too tight.
vi.setConfig({ testTimeout: 60_000 });

let close: (() => void) | undefined;
afterEach(() => close?.());

async function start(developmentMode = true) {
  const server = createGatewayServer(withSeed(), { developmentMode });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  close = () => server.close();
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  return (path: string, as?: string, init: RequestInit = {}) =>
    fetch(`${base}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(as ? { 'x-pablo-person': as } : {}) },
    }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

const elena = 'person-elena';

describe('HTTP transport', () => {
  it('refuses every request outside development mode, without sign-in', async () => {
    const api = await start(false);
    expect(await api('/objects/B-002', elena)).toEqual({ status: 401, body: { reasons: ['Authentication is required. No sign-in is configured.'] } });
  });

  it('briefs a person on an object, says when there is no briefing, and opens only the figures it has', async () => {
    const api = await start();
    const { body } = await api('/objects/ST-01/briefing', 'person-marcus');
    expect(body.briefing).toMatchObject({ verdict: expect.anything(), vitalSigns: { shown: expect.any(Array) } });
    const sites = body.briefing.vitalSigns.shown.find((f: { label: string }) => f.label === 'Sites activated');
    expect((await api(`/objects/ST-01/briefing/${sites.key}`, 'person-marcus')).body.objects).toHaveLength(sites.count);
    expect((await api('/objects/ST-01/briefing/nothing', 'person-marcus')).status).toBeGreaterThanOrEqual(400);
    expect((await api('/objects/DEC-1/briefing', 'person-ada')).body).toEqual({ briefing: null });
    // With no model connected, the verdict is the rules', as the overview gave it.
    expect((await api('/objects/ST-01/verdict', 'person-marcus')).body).toEqual({ verdict: body.briefing.verdict });
    expect((await api('/objects/DEC-1/verdict', 'person-ada')).body).toEqual({ verdict: null });
    expect((await api('/objects/PT-01/verdict', 'person-marcus')).status).toBeGreaterThanOrEqual(400);
    expect((await api('/objects/ST-01/briefing')).status).toBe(401);
  });

  it('briefs a role: authored, previewed, sent and seen by another owner; nobody else (platform spec 3.3, Briefings)', async () => {
    const api = await start();
    const post = (path: string, as: string, body: object) => api(path, as, { method: 'POST', body: JSON.stringify(body) });
    const { body } = await api(`/objects/SITE-1/overview?role=${encodeURIComponent(`${NS.ls}ClinicalDataManager`)}`, 'person-ben');
    expect(body).toMatchObject({ typeLabel: 'Site', drafts: false, start: { role: `${NS.ls}ClinicalDataManager` } });
    const draft = { ...body.start, guidance: 'Lead with the patients.' };
    expect((await post('/objects/SITE-1/overview/preview', 'person-ben', { draft })).body).toMatchObject({ draft: { shape: expect.anything() }, problems: { draft: [] } });
    // Without a model, only drafting is refused, and says so.
    const refused = await post('/objects/SITE-1/overview/draft', 'person-ben', { role: draft.role });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.body.reasons.join()).toMatch(/model/);
    expect((await post('/objects/SITE-1/overview/send', 'person-chloe', { draft })).status).toBe(403);
    const sent = await post('/objects/SITE-1/overview/send', 'person-ben', { draft });
    expect(sent.status).toBeLessThan(300);
    const set = encodeURIComponent(sent.body.created[0]);
    expect((await api(`/objects/${set}/proposed-overview`, 'person-marcus')).body).toMatchObject({ roleLabel: 'Clinical Data Manager', draft: { guidance: 'Lead with the patients.' } });
    expect((await api(`/objects/${set}/proposed-overview`, 'person-chloe')).status).toBeGreaterThanOrEqual(400);
  });

  it('asks for a principal in development mode', async () => {
    const api = await start();
    expect((await api('/objects/B-002')).status).toBe(401);
  });

  it('reads, offers methods and commits, with reasons when blocked', async () => {
    const api = await start();
    expect((await api('/objects/B-002', elena)).body.state.Quality).toBe('pending');
    const methods = (await api('/objects/B-002/methods', elena)).body as { label: string; available: boolean }[];
    expect(methods.find((m) => m.label === 'Release batch')?.available).toBe(false);

    const blocked = await api('/objects/B-002/methods/ReleaseBatch', elena, { method: 'POST', body: JSON.stringify({ inputs: { reviewer: 'person-elena' } }) });
    expect(blocked).toEqual({ status: 400, body: { reasons: ['An open quality event is raised on this batch'] } });

    const done = await api('/objects/B-002/methods/QuarantineBatch', elena, { method: 'POST', body: JSON.stringify({ inputs: { reason: 'Deviation' } }) });
    expect(done.status).toBe(201);
    expect((await api('/objects/B-002', elena)).body.state.Quality).toBe('quarantined');
    expect((await api('/commits', elena)).body).toHaveLength(1);
  });

  it('chooses a run’s steps, with why and who chose them (platform spec 3.4, Choose steps)', async () => {
    const api = await start();
    const steps = await api('/objects/B-001/methods/QuarantineBatch/steps', elena);
    expect(steps.status).toBe(200);
    expect(steps.body).toMatchObject({ chosenBy: 'rules', taken: [], steps: [{ label: 'Explain why', inputs: ['reason'] }, { label: 'Go-ahead', inputs: [] }] });
  });

  it('finds objects by type and state, with short names', async () => {
    const api = await start();
    const open = await api('/objects?type=DataQuery&dataQueryStatus=DataQueryStatus-open', 'person-ben');
    expect(open.body.map((o: { identifier: string }) => o.identifier)).toEqual(['Q-01', 'Q-02', 'Q-03']);
  });

  it('tracks a background run and its notification', async () => {
    const chloe = 'person-chloe';
    const api = await start();
    const started = await api('/objects/P-101/methods/RunSignalDetection', chloe, { method: 'POST', body: '{}' });
    expect(started.status).toBe(201);
    let run = started.body.run;
    for (let i = 0; i < 200 && run.status !== 'succeeded'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      run = (await api(`/runs/${run.run.split('/').pop()}`, chloe)).body;
    }
    expect(run.created).toEqual([{ iri: 'https://example.org/pablo-data/Signal-2', identifier: 'Signal-2' }]);
    expect((await api('/runs?object=P-101', chloe)).body).toHaveLength(1);
    expect((await api('/runs?active=true', chloe)).body).toEqual([]);
    const notices = (await api('/notifications', chloe)).body;
    expect(notices.map((n: { read: boolean }) => n.read)).toEqual([false]);
    expect((await api('/notifications/read', chloe, { method: 'POST', body: '{}' })).body).toEqual({ marked: 1 });
    expect((await api('/notifications', 'person-dev')).body).toEqual([]);
    expect((await api('/notifications/unread', chloe, { method: 'POST', body: '{}' })).status).toBe(404);
  });

  it('offers the next steps a commit opened, for its own principal only (platform spec 5.4)', async () => {
    const chloe = 'person-chloe';
    const api = await start();
    const triaged = await api('/objects/SC-004/methods/Triage', chloe, {
      method: 'POST',
      body: JSON.stringify({ inputs: { seriousness: `${NS.lst}SafetyCaseSeriousness-serious`, expectedness: `${NS.lst}SafetyCaseExpectedness-unexpected` } }),
    });
    expect(triaged.status).toBe(201);
    const next = await api('/next-steps', chloe, { method: 'POST', body: JSON.stringify({ commits: [triaged.body.commit] }) });
    expect(next.status).toBe(200);
    expect(next.body.chosenBy).toBe('ontology');
    expect(next.body.steps.map((s: { label: string; object: { identifier: string }; why: string }) => [s.label, s.object.identifier, s.why])).toEqual([['Assess', 'SC-004', 'Workflow is now triaged']]);
    expect((await api('/next-steps', elena, { method: 'POST', body: JSON.stringify({ commits: [triaged.body.commit] }) })).status).toBe(404);
    expect(await api('/next-steps', chloe, { method: 'POST', body: '{}' })).toEqual({ status: 400, body: { reasons: ['Name the commits to find next steps for'] } });
  });

  it('answers 403 and 404 with reasons', async () => {
    const api = await start();
    expect((await api('/objects/PT-03', 'person-ada')).status).toBe(403);
    expect((await api('/objects/NOPE', elena)).body).toEqual({ reasons: ['No object NOPE'] });
  });
});
