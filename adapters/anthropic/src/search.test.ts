// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NS } from '@tapestry/core/ontology/ontology';
import { withSeed } from '@tapestry/core/test/lifeSciences';
import { searchModelFromEnvironment } from './search';

// Search understood by a connected model (platform spec 5.2), with Claude.
const cdm = { person: `${NS.d}person-ben`, role: `${NS.ls}ClinicalDataManager` };

describe('the Claude search model', () => {
  it('is connected only with a key in the environment', () => {
    expect(searchModelFromEnvironment({})).toBeUndefined();
  });

  const key = process.env.TAPESTRY_ANTHROPIC_API_KEY;
  it.skipIf(!key)('understands "list all of my queries" with Claude (live, when TAPESTRY_ANTHROPIC_API_KEY is set)', async () => {
    const r = await withSeed([], { searchModel: searchModelFromEnvironment() }).search(cdm, 'list all of my queries');
    expect(r.understoodBy).toMatchObject({ model: expect.stringMatching(/^claude-/) });
    expect(r.results.map((x) => x.object.identifier)).toEqual(['Q-04', 'Q-05', 'Q-06']);
  }, 120_000);
});
