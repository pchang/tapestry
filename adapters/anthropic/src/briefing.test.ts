// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { AnthropicBriefingModel, briefingModelFromEnvironment } from './briefing';

// A briefing drafted by a connected model (platform spec 3.3, Briefings), with Claude.
vi.setConfig({ testTimeout: 30_000 });
const ben = { person: `${NS.d}person-ben` };
const PHYSICIAN = `${NS.ls}DrugSafetyPhysician`;
const now = () => new Date('2026-12-28T12:00:00Z');

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())).then(() => { server = undefined; }));

/** A server answering as the API does, and the requests it was sent. */
async function answering(status: number, body: object): Promise<{ baseURL: string; sent: { system: string; content: string }[] }> {
  const sent: { system: string; content: string }[] = [];
  server = createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => {
      const request = JSON.parse(text);
      sent.push({ system: request.system, content: request.messages[0].content });
      res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return { baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sent };
}
const message = (stop_reason: string, text: string) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-as-served', content: [{ type: 'text', text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
const bySite = { tier: 'shape', label: 'Where are the adverse events?', comment: 'Adverse events, by site.', why: 'A site that stands out is where to ask.', reading: 'spread', type: 'AdverseEvent', spreadBy: 'experiencedBy / enrolledAt' };

describe('the Claude briefing model', () => {
  it('is connected only with a key in the environment', () => {
    expect(briefingModelFromEnvironment({})).toBeUndefined();
    expect(briefingModelFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'k', PABLO_BRIEFING_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });

  it('gives the material apart from the instructions, and returns a draft the gateway has checked, with the model that served it', async () => {
    const { baseURL, sent } = await answering(200, message('end_turn', JSON.stringify({ guidance: 'Lead with safety.', questions: [bySite] })));
    const g = withSeed([], { now, briefingModel: new AnthropicBriefingModel({ apiKey: 'k', baseURL }) });
    expect(await g.draftOverview(ben, 'ST-01', PHYSICIAN)).toMatchObject({ model: 'claude-as-served', leftOut: [], draft: { guidance: 'Lead with safety.', questions: [{ type: `${NS.ls}AdverseEvent` }] } });
    expect(sent).toHaveLength(1);
    expect(sent[0].content).toMatch(/^<material>\n\{"type":\{"name":"Study"[\s\S]+<\/material>\n<reference>[\s\S]+<\/reference>\n<limits>/);
    expect(sent[0].system).not.toContain('AdverseEvent');
  });

  it('is given how the role uses its briefing apart, when that is known, and told what the counts do not show', async () => {
    const { baseURL, sent } = await answering(200, message('end_turn', JSON.stringify({ guidance: 'Lead with safety.', questions: [bySite] })));
    const model = new AnthropicBriefingModel({ apiKey: 'k', baseURL });
    const use = { visits: 12, figures: [{ label: 'Overdue', visitsWithSomethingToOpen: 9, opened: 0 }], visitsAsking: 4, askedAbout: [{ name: 'AdverseEvent', label: 'Adverse Events', visits: 3 }] };
    const request = { material: {} as never, reference: { label: 'Holds work', guidance: '' }, limits: {} as never };
    await model.write({ ...request, use });
    await model.write(request);
    expect(sent[0].content).toContain(`<use>\n${JSON.stringify(use)}\n</use>`);
    expect(sent[0].system).toMatch(/A figure seldom opened may still be read at a glance/);
    expect(sent[1].content).not.toContain('<use>');
  });

  it('asks again with what did not pass', async () => {
    const { baseURL, sent } = await answering(200, message('end_turn', JSON.stringify({ guidance: 'Lead with safety.', questions: [bySite, { ...bySite, label: 'Invented', type: 'Unicorn' }] })));
    const g = withSeed([], { now, briefingModel: new AnthropicBriefingModel({ apiKey: 'k', baseURL }) });
    expect((await g.draftOverview(ben, 'ST-01', PHYSICIAN)).leftOut).toMatchObject([{ label: 'Invented' }]);
    expect(sent).toHaveLength(3);
    expect(sent[1].content).toMatch(/<refused>[\s\S]+names Unicorn, which it was not given/);
  });

  it.each([
    ['declines', 200, message('refusal', ''), /The model declined to draft it\./],
    ['is cut short', 200, message('max_tokens', '{"guidance": "Lead'), /The draft was cut off before it was finished\./],
    ['answers something else', 200, message('end_turn', '{"sentence": "Hello"}'), /The model did not return a briefing\./],
    ['is overloaded', 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, /Claude is overloaded/],
  ])('says why when Claude %s', async (_name, status, body, why) => {
    const { baseURL } = await answering(status, body);
    const g = withSeed([], { now, briefingModel: new AnthropicBriefingModel({ apiKey: 'k', baseURL }) });
    await expect(g.draftOverview(ben, 'ST-01', PHYSICIAN)).rejects.toMatchObject({ status: 502, reasons: [expect.stringMatching(why)] });
  });

  const key = process.env.PABLO_ANTHROPIC_API_KEY;
  it.skipIf(!key)('drafts a briefing that passes the checks (live, when PABLO_ANTHROPIC_API_KEY is set)', async () => {
    const g = withSeed([], { now, briefingModel: briefingModelFromEnvironment() });
    const { draft } = await g.draftOverview(ben, 'ST-01', PHYSICIAN);
    expect(draft.questions.length).toBeGreaterThan(2);
  }, 720_000);
});
