// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { AnthropicReadingModel, readingModelFromEnvironment } from './reading';

// A document read into structure by a connected model (platform spec 3.3, Starting points), with Claude.
vi.setConfig({ testTimeout: 30_000 });
const grace = { person: `${NS.d}person-grace` };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Pages/Kids[2 0 R]/Count 1>>endobj\n2 0 obj<</Type/Page/Parent 1 0 R>>endobj\n%%EOF').toString('base64');

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())).then(() => { server = undefined; }));

interface Sent { system: string; stream: boolean; tools?: unknown; messages: { content: { type: string; text?: string; title?: string; source?: { media_type: string; data: string } }[] }[] }

/** A server that streams an answer as the API does, and the requests it was sent. */
async function streaming(stop_reason: string, text: string): Promise<{ baseURL: string; sent: Sent[] }> {
  const sent: Sent[] = [];
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      sent.push(JSON.parse(body));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const event = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      event('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-as-served', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
      event('content_block_stop', { index: 0 });
      event('message_delta', { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } });
      event('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return { baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sent };
}
const read = { values: [{ field: 'protocolName', value: 'AURORA-1 protocol' }], parts: [{ key: 'v1', type: 'PlannedVisit', values: [{ field: 'plannedVisitName', value: 'Baseline' }], page: 1 }] };
const file = { name: 'synopsis.pdf', data: PDF };

describe('the Claude reading model', () => {
  it('is connected only with a key in the environment', () => {
    expect(readingModelFromEnvironment({})).toBeUndefined();
    expect(readingModelFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'k', PABLO_READING_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });

  it('gives the document and the fields apart from the instructions, without tools, and returns what the gateway has checked', async () => {
    const { baseURL, sent } = await streaming('end_turn', JSON.stringify(read));
    const g = withSeed([], { readingModel: new AnthropicReadingModel({ apiKey: 'k', baseURL }) });
    const whole = await g.startWhole(grace, `${NS.ls}Protocol`, { file });
    expect(whole).toMatchObject({ model: 'claude-as-served', leftOut: [], values: { protocolName: 'AURORA-1 protocol' }, parts: [{ title: 'Baseline', page: 1 }] });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ stream: true });
    expect(sent[0].tools).toBeUndefined();
    const [document, task] = sent[0].messages[0].content;
    expect(document).toMatchObject({ type: 'document', title: 'synopsis.pdf', source: { media_type: 'application/pdf', data: PDF } });
    expect(task.text).toMatch(/^<object>\n\{"name":"Protocol"[\s\S]+<part-types>[\s\S]+"PlannedVisit"[\s\S]+<limits>/);
    // The instructions are the platform's: they name no type of the domain.
    expect(sent[0].system).not.toMatch(/protocol|visit|patient/i);
  });

  it('says why nothing was read when the model declines, runs out of room or gives something else', async () => {
    const failing = async (stop: string, text: string) => {
      const { baseURL } = await streaming(stop, text);
      const model = new AnthropicReadingModel({ apiKey: 'k', baseURL });
      const error = await model.read({ document: { ...file, pages: 1 }, object: { name: 'X', label: 'x', fields: [] }, parts: [], mostParts: 1 }).catch((e: Error) => e.message);
      await new Promise<void>((done) => server!.close(() => done()));
      server = undefined;
      return error;
    };
    expect(await failing('refusal', '')).toBe('The model declined to read it.');
    expect(await failing('max_tokens', '{')).toBe('The document holds more than could be read in one go.');
    expect(await failing('end_turn', '{"values":[]}')).toBe('The model did not return what it read.');
  });
});
