// @vitest-environment node
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { AnthropicAskModel, askModelFromEnvironment } from './ask';

// Asking a question (platform spec 5.2) with the Claude-backed model, against a stand-in Messages API.
vi.setConfig({ testTimeout: 30_000 });

const ben = { person: `${NS.d}person-ben`, role: `${NS.ls}ClinicalDataManager` };

const find = (input: Partial<{ types: string[]; states: string[]; linked_to: string[]; words: string[]; mine: boolean }>) => ({
  types: [],
  states: [],
  linked_to: [],
  words: [],
  mine: false,
  ...input,
});


/** A stand-in for the Messages API: answers each request with the next scripted response, and keeps the requests. */
async function standIn(responses: object[]) {
  const requests: { body: Record<string, unknown>; headers: IncomingMessage['headers'] }[] = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    requests.push({ body: JSON.parse(raw), headers: req.headers });
    const next = responses.shift();
    res.writeHead(next ? 200 : 500, { 'content-type': 'application/json' });
    res.end(JSON.stringify(next ?? { type: 'error', error: { type: 'api_error', message: 'no more' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { requests, baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}

const message = (content: object[], stop_reason: string) => ({
  id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason, stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

describe('AnthropicAskModel', () => {
  it('runs the tools Claude calls, returns their results together, and ends with give_answer', async () => {
    const api = await standIn([
      message([
        { type: 'tool_use', id: 't1', name: 'find_objects', input: find({ types: ['Adverse Event'], states: ['serious'] }) },
        { type: 'tool_use', id: 't2', name: 'count_objects', input: { type: 'Adverse Event', states: [], group_by: '' } },
      ], 'tool_use'),
      message([{ type: 'tool_use', id: 't3', name: 'give_answer', input: { status: 'answered', text: 'Two of five are serious.', cited: ['AE-003', 'AE-005'] } }], 'tool_use'),
    ]);
    try {
      const model = new AnthropicAskModel({ apiKey: 'test-key', baseURL: api.baseURL });
      const result = await withSeed([], { askModel: model }).ask(ben, 'how many events are serious?');
      expect(result.answer).toMatchObject({ status: 'answered', text: 'Two of five are serious.', model: 'claude-opus-5-5' });
      expect(result.answer!.cited.map((c) => c.identifier)).toEqual(['AE-003', 'AE-005']);

      const [first, second] = api.requests;
      expect(first.body).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'medium' }, fallbacks: 'default' });
      expect(first.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
      expect((first.body.tools as { name: string; strict: boolean }[]).map((t) => [t.name, t.strict])).toEqual([
        ['find_objects', true], ['read_object', true], ['count_objects', true], ['methods_for', true], ['give_answer', true],
      ]);
      expect(JSON.stringify(first.body.messages)).toContain('<question>\\nhow many events are serious?\\n</question>');
      // Both results go back in one message, in the order of the calls.
      const results = (second.body.messages as { role: string; content: { type: string; tool_use_id: string; content: string }[] }[]).at(-1)!;
      expect(results.content.map((r) => r.tool_use_id)).toEqual(['t1', 't2']);
      expect(JSON.parse(results.content[1].content)).toEqual({ type: 'Adverse Event', total: 5 });
    } finally {
      api.close();
    }
  });

  it('sends the conversation so far as the turns it was, with the context in the first', async () => {
    const api = await standIn([message([{ type: 'tool_use', id: 't1', name: 'give_answer', input: { status: 'answered', text: 'AE-003.', cited: [] } }], 'tool_use')]);
    try {
      await withSeed([], { askModel: new AnthropicAskModel({ apiKey: 'k', baseURL: api.baseURL }) }).ask(ben, 'and which are overdue?', [
        { question: 'which serious events are not reported?', answer: 'AE-003 and AE-005.' },
      ]);
      const sent = api.requests[0].body.messages as { role: string; content: string }[];
      expect(sent.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
      expect(sent[0].content).toMatch(/^<context>\n[\s\S]*<question>\nwhich serious events are not reported\?\n<\/question>$/);
      expect(sent[1].content).toBe('AE-003 and AE-005.');
      expect(sent[2].content).toBe('<question>\nand which are overdue?\n</question>');
    } finally {
      api.close();
    }
  });

  it('gives Claude the list a question is asked within, as data before the question', async () => {
    const api = await standIn([message([{ type: 'tool_use', id: 't1', name: 'give_answer', input: { status: 'answered', text: 'One.', cited: ['AE-003'] } }], 'tool_use')]);
    try {
      const result = await withSeed([], { askModel: new AnthropicAskModel({ apiKey: 'k', baseURL: api.baseURL }) }).ask(ben, 'the ones that needed a hospital stay', [], [], ['AE-001', 'AE-003']);
      const first = (api.requests[0].body.messages as { content: string }[])[0].content;
      expect(first).toMatch(/<\/context>\n<list>\n\{"identifier":"AE-001"[^\n]*\n\{"identifier":"AE-003"[^\n]*\n<\/list>\n<question>/);
      expect(result.answer!.cited.map((c) => c.identifier)).toEqual(['AE-003']);
    } finally {
      api.close();
    }
  });

  it('gives Claude the objects asked about with the context', async () => {
    const api = await standIn([message([{ type: 'tool_use', id: 't1', name: 'give_answer', input: { status: 'answered', text: 'It waits.', cited: ['AE-003'] } }], 'tool_use')]);
    try {
      const result = await withSeed([], { askModel: new AnthropicAskModel({ apiKey: 'k', baseURL: api.baseURL }) }).ask(ben, 'Summarize AE-003', [], ['AE-003']);
      const first = (api.requests[0].body.messages as { content: string }[])[0].content;
      expect(first).toMatch(/<\/context>\n<about>\n\{"identifier":"AE-003"[\s\S]*<\/about>\n<question>\nSummarize AE-003\n<\/question>$/);
      expect(result.answer!.cited.map((c) => c.identifier)).toEqual(['AE-003']);
    } finally {
      api.close();
    }
  });

  it('asks for give_answer once when Claude answers in plain text, then takes the text', async () => {
    const api = await standIn([message([{ type: 'text', text: 'Five.' }], 'end_turn'), message([{ type: 'text', text: 'There are five.' }], 'end_turn')]);
    try {
      const result = await withSeed([], { askModel: new AnthropicAskModel({ apiKey: 'k', baseURL: api.baseURL }) }).ask(ben, 'how many events?');
      expect(result.answer).toMatchObject({ status: 'answered', text: 'There are five.', cited: [] });
      expect(JSON.stringify(api.requests[1].body.messages)).toContain('Finish by calling give_answer');
    } finally {
      api.close();
    }
  });

  it('falls back to search when Claude declines, and never runs a tool from that turn', async () => {
    const api = await standIn([message([{ type: 'tool_use', id: 't1', name: 'read_object', input: { identifier: 'AE-003' } }], 'refusal')]);
    try {
      const gateway = withSeed([], { askModel: new AnthropicAskModel({ apiKey: 'k', baseURL: api.baseURL }) });
      const before = gateway.reads().length;
      const result = await gateway.ask(ben, 'serious adverse events');
      expect(result.searched).toBe('The model could not answer, so the question was searched. The model declined to answer.');
      expect(gateway.reads().length).toBe(before);
    } finally {
      api.close();
    }
  });

  it('answers as unanswerable when the question takes more steps than allowed', async () => {
    const loop = () => message([{ type: 'tool_use', id: `t${Math.random()}`, name: 'count_objects', input: { type: 'Study', states: [], group_by: '' } }], 'tool_use');
    const api = await standIn(Array.from({ length: 12 }, loop));
    try {
      const result = await withSeed([], { askModel: new AnthropicAskModel({ apiKey: 'k', baseURL: api.baseURL }) }).ask(ben, 'count forever');
      expect(result.answer).toMatchObject({ status: 'cannot answer', text: 'This question needed more steps than a question may take. Try asking about one thing at a time.' });
      expect(api.requests).toHaveLength(12);
    } finally {
      api.close();
    }
  });

  const key = process.env.PABLO_ANTHROPIC_API_KEY;
  it.skipIf(!key)('answers "which serious adverse events are not reported to safety yet?" with Claude (live, when PABLO_ANTHROPIC_API_KEY is set)', async () => {
    const result = await withSeed([], { askModel: askModelFromEnvironment() }).ask(ben, 'Which serious adverse events are not reported to safety yet?');
    expect(result.answer).toMatchObject({ status: 'answered', model: expect.stringMatching(/^claude-/) });
    expect(result.answer!.cited.map((c) => c.identifier)).toEqual(expect.arrayContaining(['AE-003', 'AE-005']));
  }, 300_000);

  it('is connected only with a key in the environment', () => {
    expect(askModelFromEnvironment({})).toBeUndefined();
    expect(askModelFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'k', PABLO_ASK_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });
});
