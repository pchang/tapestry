import { describe, expect, it } from 'vitest';
import { apiBase, worldOfPage } from './worldAddress';

// The page reads which world it shows from its own address (deployment.md, Worlds).
describe('the world a page shows', () => {
  it('is named by /worlds/<name>/, and its gateway answers under that address', () => {
    expect(worldOfPage('/worlds/claims-v2/')).toBe('claims-v2');
    expect(worldOfPage('/worlds/claims-v2')).toBe('claims-v2');
    expect(apiBase('/worlds/claims-v2/')).toBe('/worlds/claims-v2/api');
  });

  it('is the main world at any other address', () => {
    expect(worldOfPage('/')).toBeUndefined();
    expect(apiBase('/')).toBe('/api');
    expect(apiBase('/index.html')).toBe('/api');
  });

  it('is never read from a name an address cannot hold', () => {
    expect(worldOfPage('/worlds/Claims/')).toBeUndefined();
    expect(worldOfPage('/worlds/-claims/')).toBeUndefined();
    expect(worldOfPage('/worlds/../api/')).toBeUndefined();
    expect(apiBase('/worlds//')).toBe('/api');
  });
});
