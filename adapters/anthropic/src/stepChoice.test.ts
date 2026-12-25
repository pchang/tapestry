// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { stepModelFromEnvironment } from './stepChoice';

// A run's steps placed by a connected model (platform spec 5.4, Who chooses), with Claude.
const chloe = { person: `${NS.d}person-chloe` };

describe('the Claude step model', () => {
  it('is connected only with a key in the environment', () => {
    expect(stepModelFromEnvironment({})).toBeUndefined();
    expect(stepModelFromEnvironment({ PABLO_ANTHROPIC_API_KEY: 'k', PABLO_STEP_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });

  const key = process.env.PABLO_ANTHROPIC_API_KEY;
  it.skipIf(!key)('places the duplicate to flag within its allowed classes (live, when PABLO_ANTHROPIC_API_KEY is set)', async () => {
    const g = withSeed([], { stepModel: stepModelFromEnvironment() });
    const choice = await g.chooseSteps(chloe, 'SC-001', `${NS.ls}FlagDuplicate`);
    expect(choice).toMatchObject({ chosenBy: 'model', model: expect.stringMatching(/^claude-/) });
    const step = choice.steps.find((s) => s.inputs.includes('candidateCase'));
    expect(['Weigh alternatives', 'Pick from what exists']).toContain(step?.label);
    expect(step?.why.length).toBeGreaterThan(10);
    expect(choice.steps.at(-1)?.label).toBe('Go-ahead');
  }, 120_000);
});
