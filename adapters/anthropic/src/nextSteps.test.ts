// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NS } from '@tapestry/core/ontology/ontology';
import { withSeed } from '@tapestry/core/test/lifeSciences';
import { nextStepModelFromEnvironment } from './nextSteps';

// Next steps chosen by a connected model (platform spec 5.4, Next steps), with Claude.
const chloe = { person: `${NS.d}person-chloe` };

describe('the Claude next step model', () => {
  it('is connected only with a key in the environment', () => {
    expect(nextStepModelFromEnvironment({})).toBeUndefined();
    expect(nextStepModelFromEnvironment({ TAPESTRY_ANTHROPIC_API_KEY: 'k', TAPESTRY_NEXT_STEP_MODEL: 'claude-sonnet-5-5' })?.model).toBe('claude-sonnet-5-5');
  });

  const key = process.env.TAPESTRY_ANTHROPIC_API_KEY;
  it.skipIf(!key)('offers Assess after a serious, unexpected case is triaged (live, when TAPESTRY_ANTHROPIC_API_KEY is set)', async () => {
    const g = withSeed([], { nextStepModel: nextStepModelFromEnvironment() });
    const triaged = await g.commit(chloe, 'SC-004', `${NS.ls}Triage`, { seriousness: `${NS.lst}SafetyCaseSeriousness-serious`, expectedness: `${NS.lst}SafetyCaseExpectedness-unexpected` });
    const result = await g.nextSteps(chloe, [triaged.commit]);
    expect(result).toMatchObject({ chosenBy: 'model', model: expect.stringMatching(/^claude-/) });
    expect(result.steps.map((s) => [s.label, s.object.identifier])).toContainEqual(['Assess', 'SC-004']);
  }, 120_000);
});
