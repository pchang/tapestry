// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { AnthropicAskModel } from './ask';
import { AnthropicSearchModel } from './search';

// When a model fails (platform spec 3.4): the person reads why. The real client, against a server answering as the API does.
const ben = { person: `${NS.d}person-ben`, role: `${NS.ls}ClinicalResearchAssociate` };
const KEY = 'sk-ant-secret-never-shown';

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())).then(() => { server = undefined; }));

async function answering(status: number, type: string, message: string): Promise<string> {
  server = createServer((_req, res) => {
    res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
    res.end(JSON.stringify({ type: 'error', error: { type, message } }));
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const asked = async (baseURL: string) => (await withSeed([], { askModel: new AnthropicAskModel({ apiKey: KEY, baseURL }) }).ask(ben, 'serious adverse events')).searched;
const SEARCHED = 'The model could not answer, so the question was searched.';

describe('a failure of Claude, as the person reads it', () => {
  it.each([
    [401, 'authentication_error', 'invalid x-api-key', 'Claude rejected the API key. It may be mistyped, incomplete or revoked.'],
    [400, 'invalid_request_error', 'Your credit balance is too low', "Claude refused the request. Claude's API said: Your credit balance is too low."],
    [402, 'billing_error', 'Payment failed.', "Claude reports a billing problem with the account the API key belongs to. Claude's API said: Payment failed."],
    [403, 'permission_error', 'Not allowed', "Claude does not allow this API key to do this. Claude's API said: Not allowed."],
    [404, 'not_found_error', 'model: claude-x', "Claude does not offer the model this API key asked for. Claude's API said: model: claude-x."],
    [429, 'rate_limit_error', 'slow down', 'Claude is limiting requests, or the account has reached its spending limit. Try again in a minute.'],
    [529, 'overloaded_error', 'Overloaded', 'Claude is overloaded or having trouble. Try again in a few minutes.'],
  ])('says why on %i', async (status, type, message, reason) => {
    const searched = await asked(await answering(status, type, message));
    expect(searched).toBe(`${SEARCHED} ${reason}`);
    expect(searched).not.toContain(KEY);
  }, 30_000);

  it('says it could not be reached when nothing answers', async () => {
    const baseURL = await answering(200, '', '');
    await new Promise<void>((done) => server!.close(() => done()));
    server = undefined;
    expect(await asked(baseURL)).toBe(`${SEARCHED} Claude could not be reached. Check the network connection, including any VPN or firewall.`);
  }, 30_000);

  it('says why a search was read against the ontology instead', async () => {
    const baseURL = await answering(401, 'authentication_error', 'invalid x-api-key');
    const result = await withSeed([], { searchModel: new AnthropicSearchModel({ apiKey: KEY, baseURL }) }).search(ben, 'serious adverse events');
    expect(result.understoodBy).toEqual({ ontology: true, reason: 'The model could not understand the search. Claude rejected the API key. It may be mistyped, incomplete or revoked.' });
    expect(result.total).toBe(2);
  }, 30_000);
});
