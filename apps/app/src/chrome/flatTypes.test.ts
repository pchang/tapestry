import { describe, expect, it } from 'vitest';
import { flatTypes } from './AppSidebar';

const type = (t: string, pluralLabel: string) => ({ type: `urn:t:${t}`, label: t, pluralLabel, count: 1 });

// Navigation is one flat list, alphabetical, each type once; domains are never headings (platform spec 5.1).
describe('the sidebar’s types', () => {
  it('are one list across domains, alphabetical by plural name whatever the case, each once', () => {
    const domains = [
      { domain: 'urn:d:safety', label: 'Safety', types: [type('Signal', 'Signals'), type('CAPA', 'CAPAs'), type('Product', 'Products')] },
      { domain: 'urn:d:science', label: 'Science', types: [type('Batch', 'Batches'), type('Compound', 'Compounds'), type('Product', 'Products')] },
    ];
    expect(flatTypes(domains as never).map((t) => t.pluralLabel)).toEqual(['Batches', 'CAPAs', 'Compounds', 'Products', 'Signals']);
  });
});
