// @vitest-environment node
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { AnthropicPersonModel, personModelFromEnvironment, personTask } from './person';

// The stand-in person of the evaluation set (spec/domain-studio.md, 5), against a stand-in Messages API.
vi.setConfig({ testTimeout: 30_000 });

async function standIn(responses: object[]) {
  const requests: Record<string, unknown>[] = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    requests.push(JSON.parse(raw));
    const next = responses.shift();
    res.writeHead(next ? 200 : 500, { 'content-type': 'application/json' });
    res.end(JSON.stringify(next ?? { type: 'error', error: { type: 'api_error', message: 'no more' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { requests, baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}

const message = (text: string, stop_reason = 'end_turn') => ({
  id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason, stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});
const asked = { notes: 'We pay claims after an adjuster looks at them.', turns: [{ speaker: 'skill' as const, text: 'What does your team keep track of?', why: 'w' }] };

describe('AnthropicPersonModel', () => {
  it('answers the last question from the notes, in plain text', async () => {
    const api = await standIn([message(' Claims, mostly. ')]);
    try {
      expect(await new AnthropicPersonModel({ apiKey: 'k', baseURL: api.baseURL }).answer(asked)).toBe('Claims, mostly.');
      expect(api.requests[0]).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low' } });
      expect(api.requests[0].tools).toBeUndefined();
    } finally {
      api.close();
    }
  });

  it('is given the notes and the conversation, with the guide and itself named', () => {
    expect(personTask({ notes: ' n ', turns: [{ speaker: 'skill', text: 'Q?' }, { speaker: 'person', text: 'A.' }, { speaker: 'skill', text: 'Q2?' }] })).toBe(
      '<notes>\nn\n</notes>\n<conversation>\n{"speaker":"guide","text":"Q?"}\n{"speaker":"you","text":"A."}\n{"speaker":"guide","text":"Q2?"}\n</conversation>\nAnswer the guide\'s last question.',
    );
  });

  it('refuses when there is no question, and fails on a refusal, a cut-off or an empty answer', async () => {
    const api = await standIn([message('x', 'refusal'), message('x', 'max_tokens'), message('  ')]);
    try {
      const person = new AnthropicPersonModel({ apiKey: 'k', baseURL: api.baseURL });
      await expect(person.answer({ notes: 'n', turns: [] })).rejects.toThrow('There is no question to answer');
      await expect(person.answer(asked)).rejects.toThrow('declined');
      await expect(person.answer(asked)).rejects.toThrow('cut off');
      await expect(person.answer(asked)).rejects.toThrow('no answer');
    } finally {
      api.close();
    }
  });

  it('comes from the environment only with a key', () => {
    expect(personModelFromEnvironment({})).toBeUndefined();
    expect(personModelFromEnvironment({ TAPESTRY_ANTHROPIC_API_KEY: 'k', TAPESTRY_PERSON_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });
});
