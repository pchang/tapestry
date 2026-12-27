// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { GatewayError } from '@pablo/core/gateway/gateway';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { AnthropicDrafter, drafterFromEnvironment } from './drafter';

// Generated drafts (platform spec 3.4) with the Claude drafter.
vi.setConfig({ testTimeout: 30_000 });

const chloe = { person: `${NS.d}person-chloe`, role: `${NS.ls}DrugSafetyPhysician` };
const NARRATIVE = `${NS.ls}GenerateNarrative`;

async function rejected(promise: Promise<unknown>): Promise<GatewayError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('Expected the gateway to refuse');
}

describe('the Claude drafter', () => {
  it('is connected only by the deployment’s key', () => {
    expect(drafterFromEnvironment({})).toBeUndefined();
    expect(drafterFromEnvironment({ PABLO_ANTHROPIC_API_KEY: '  ' })).toBeUndefined();
    const drafter = drafterFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'sk-ant-not-a-real-key' });
    expect(drafter?.model).toBe('claude-opus-5-5');
    expect(drafterFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'k', PABLO_DRAFTING_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });

  it('turns a refused credential into a reason, and records nothing', async () => {
    // A real request to the Claude API with a key that is not valid: the API answers 401.
    const gateway = withSeed([], { drafter: new AnthropicDrafter({ apiKey: 'sk-ant-not-a-real-key' }) });
    const refusal = await rejected(gateway.draft(chloe, 'SC-003', NARRATIVE));
    expect(refusal.status).toBe(502);
    expect(refusal.reasons).toEqual(['Claude rejected the API key. It may be mistyped, incomplete or revoked. Nothing was recorded.']);
  });

  const key = process.env.PABLO_ANTHROPIC_API_KEY;
  it.skipIf(!key)('drafts a narrative for SC-003 with Claude (live, when PABLO_ANTHROPIC_API_KEY is set)', async () => {
    const gateway = withSeed([], { drafter: drafterFromEnvironment() });
    const draft = await gateway.draft(chloe, 'SC-003', NARRATIVE);
    expect(draft.model).toMatch(/^claude-/);
    expect(draft.text).toMatch(/SC-003|patient/);
    expect(draft.text.toLowerCase()).not.toMatch(/\bsubject\b/);
  }, 120_000);
});
