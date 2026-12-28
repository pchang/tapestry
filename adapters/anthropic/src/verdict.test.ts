// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { AnthropicVerdictModel, verdictModelFromEnvironment } from './verdict';

// A briefing's verdict worded by a connected model (platform spec 3.3, Briefings), with Claude.
vi.setConfig({ testTimeout: 30_000 });
const ben = { person: `${NS.d}person-ben` };
const now = () => new Date('2026-12-28T12:00:00Z');

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())).then(() => { server = undefined; }));

/** A server answering as the API does, and the requests it was sent. */
async function answering(status: number, body: object): Promise<{ baseURL: string; sent: string[] }> {
  const sent: string[] = [];
  server = createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => {
      sent.push(text);
      res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return { baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sent };
}
const message = (stop_reason: string, text: string) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-as-served', content: [{ type: 'text', text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });

describe('the Claude verdict model', () => {
  it('is connected only with a key in the environment', () => {
    expect(verdictModelFromEnvironment({})).toBeUndefined();
    expect(verdictModelFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'k', PABLO_VERDICT_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });

  it('gives the figures and the guidance apart, and returns the sentence with the model that served it', async () => {
    const { baseURL, sent } = await answering(200, message('end_turn', JSON.stringify({ sentence: 'SITE-1 is the place to start.' })));
    const g = withSeed([], { now, verdictModel: new AnthropicVerdictModel({ apiKey: 'k', baseURL }) });
    expect(await g.verdict(ben, 'ST-01')).toEqual({ health: 'at risk', sentence: 'SITE-1 is the place to start.', model: 'claude-as-served' });
    const task = JSON.parse(sent[0]).messages[0].content as string;
    expect(task).toMatch(/^<guidance>[\s\S]+<\/guidance>\n<page>\n\{"about"/);
    expect(task.slice(task.indexOf('<page>'))).not.toContain('"guidance"');
  });

  it.each([
    ['declines', 200, message('refusal', ''), /The model declined to word the verdict\./],
    ['is cut short', 200, message('max_tokens', '{"sentence": "SITE-1 is'), /The model did not return a sentence\./],
    ['is overloaded', 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, /Claude is overloaded/],
  ])('leaves the rules’ sentence, with why, when Claude %s', async (_name, status, body, why) => {
    const { baseURL } = await answering(status, body);
    const g = withSeed([], { now, verdictModel: new AnthropicVerdictModel({ apiKey: 'k', baseURL }) });
    expect(await g.verdict(ben, 'ST-01')).toEqual({ health: 'at risk', sentence: '10 overdue visits.', reason: expect.stringMatching(why) });
  });

  const key = process.env.PABLO_ANTHROPIC_API_KEY;
  it.skipIf(!key)('words the study for the Clinical Data Manager within the checks (live, when PABLO_ANTHROPIC_API_KEY is set)', async () => {
    const g = withSeed([], { now, verdictModel: verdictModelFromEnvironment() });
    expect(await g.verdict(ben, 'ST-01')).toMatchObject({ health: 'at risk', model: expect.stringMatching(/^claude-/) });
  }, 60_000);
});
