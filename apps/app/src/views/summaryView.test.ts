import { describe, expect, it } from 'vitest';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { validateView } from '@pablo/pack-patternfly/validateView';
import type { ListSummary, ObjectSummary } from '../data/client';
import { LIST_FILTER_FIELD, token } from './narrowing';
import { buildTypeView, NO_CONTROLS } from './orientView';

// The summary of a list (platform spec 5.2; design system spec 4.3).

const objects = Array.from({ length: 6 }, (_, i) => ({ iri: `urn:${i}`, identifier: `Q-${i}`, type: 'urn:Query', typeLabel: 'Data Query', pluralLabel: 'Data Queries', title: `Query ${i}`, state: { Status: 'open' } }) as ObjectSummary);
const summary: ListSummary = {
  of: 6,
  count: 6,
  statistics: [
    { kind: 'lifecycle', key: 'state:Status', label: 'Status', ordered: true, parts: [{ value: 'open', label: 'open', count: 4 }, { value: 'closed', label: 'closed', count: 1 }, { value: 'none', label: 'None', count: 1 }] },
    { kind: 'attention', key: 'attention', label: 'Attention', parts: [{ value: 'overdue', label: 'overdue', count: 2 }] },
    { kind: 'amount', key: 'property:age', label: 'Age', amount: { count: 5, lowest: 1, middle: 1200.5, highest: 3000, unit: 'days' } },
    { kind: 'spread', key: 'link:site', label: 'Site', parts: ['a', 'b', 'c', 'd', 'e'].map((v, i) => ({ value: v, label: v, count: 5 - i })) },
  ],
};
const view = (s: ListSummary, chosen: string[] = []) =>
  buildTypeView('Data Queries', objects, { controls: { ...NO_CONTROLS, summary: s, narrowing: { attributes: [], chosen: new Set(chosen), asking: false, askable: true } } });
const all = (n: ViewNode): ViewNode[] => [n, ...(n.children ?? []).flatMap(all)];
const labels = (n: ViewNode) => all(n).map((x) => x.props?.label).filter(Boolean);
const button = (n: ViewNode, label: string) => all(n).find((x) => x.component === 'Button' && x.props?.label === label)!;

describe('the summary of a list', () => {
  it('stands between the heading and the bar, and is built from the catalog', () => {
    const v = view(summary);
    expect(validateView(v).errors).toEqual([]);
    const at = (c: string) => all(v.root).findIndex((n) => n.component === c);
    expect(at('Title')).toBeLessThan(at('ExpandableSection'));
    expect(at('ExpandableSection')).toBeLessThan(at('Toolbar'));
  });

  it('gives every figure in words, and says where the rest of a spread is', () => {
    const said = labels(view(summary).root);
    expect(said).toEqual(expect.arrayContaining(['open 4', 'closed 1', 'None 1', 'overdue 2', 'Lowest 1, middle 1,200.5, highest 3,000 days', '5 of 6 have one', 'c 3', '2 more in Filter']));
    expect(said).not.toContain('d 2');
  });

  it('draws every figure alike: its bar first, then its words', () => {
    const items = all(view(summary).root).filter((n) => n.component === 'GridItem' && all(n).some((x) => x.component === 'Chart'));
    expect(items).toHaveLength(4);
    for (const item of items) {
      const inside = all(item).map((n) => n.component);
      const words = all(item).findIndex((n) => n.component === 'Button' || n.component === 'Content');
      expect(inside.indexOf('Chart')).toBeLessThan(words);
    }
  });

  it('chooses a value of Filter with a part, and takes it away with the same one', () => {
    const open = token('state:Status', 'open');
    const site = token('link:site', 'a');
    expect(button(view(summary, [site]).root, 'open 4')).toMatchObject({ props: { isChosen: false }, fills: { field: LIST_FILTER_FIELD, value: `${site} ${open}` } });
    expect(button(view(summary, [site, open]).root, 'open 4')).toMatchObject({ props: { isChosen: true }, fills: { field: LIST_FILTER_FIELD, value: site } });
  });

  it('says of how many once the list is narrowed, and holds when nothing is left', () => {
    const none: ListSummary = { ...summary, count: 0, statistics: [{ ...summary.statistics[2], amount: { count: 0 } }, { ...summary.statistics[3], parts: summary.statistics[3].parts!.map((p) => ({ ...p, count: 0 })) }] };
    const v = view(none);
    expect(validateView(v).errors).toEqual([]);
    expect(all(v.root).find((n) => n.component === 'ExpandableSection')!.props!.toggleTextExpanded).toBe('Summary of 0 of 6 data queries');
    expect(labels(v.root)).toContain('None of those shown has one.');
  });
});
