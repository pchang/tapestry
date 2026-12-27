import { describe, expect, it } from 'vitest';
import type { ListAttribute, ObjectSummary } from '../data/client';
import { chosenValues, filterGroups, isNarrowed, narrowed, pluralOf, shownOf, token, type Narrowing } from './narrowing';
import { buildTypeView, NO_CONTROLS } from './orientView';
import { askedOf } from './useNarrowing';
import { validateView } from '@pablo/pack-patternfly/validateView';

// Narrowing a list (platform spec 5.2; design system spec 4.3).

const object = (n: number, status: string, type = 'urn:Query'): ObjectSummary =>
  ({ iri: `urn:${n}`, identifier: `Q-${n}`, type, typeLabel: 'Data Query', pluralLabel: 'Data Queries', title: `Query ${n}`, state: { Status: status } }) as ObjectSummary;
const objects = [object(1, 'open'), object(2, 'open'), object(3, 'answered'), object(4, 'closed')];
const status: ListAttribute = {
  key: 'state:Status',
  label: 'Status',
  values: ['open', 'answered', 'closed'].map((v) => ({ value: v, label: v })),
  held: Object.fromEntries(objects.map((o) => [o.iri, [o.state.Status]])),
};
const site: ListAttribute = { key: 'link:site', label: 'Site', values: [{ value: 'a', label: 'North' }, { value: 'b', label: 'Lakeside' }], held: { 'urn:1': ['a'], 'urn:2': ['b'], 'urn:3': ['a'], 'urn:4': ['b'] } };
const by = (chosen: string[], more: Partial<Narrowing> = {}): Narrowing => ({ attributes: [status, site], chosen: new Set(chosen), asking: false, askable: true, ...more });
const ids = (n: Narrowing) => narrowed(objects, n).map((o) => o.identifier);

describe('narrowing', () => {
  it('widens within an attribute, narrows across attributes and by what was asked', () => {
    expect(ids(by([]))).toHaveLength(4);
    expect(ids(by([token('state:Status', 'open'), token('state:Status', 'answered')]))).toEqual(['Q-1', 'Q-2', 'Q-3']);
    const both = by([token('state:Status', 'open'), token('state:Status', 'answered'), token('link:site', 'a')]);
    expect(ids(both)).toEqual(['Q-1', 'Q-3']);
    expect(ids({ ...both, asked: { question: 'x', found: new Set(['urn:3', 'urn:4']), matched: {}, said: [] } })).toEqual(['Q-3']);
    // A question that found nothing narrows nothing.
    expect(isNarrowed(by([], { asked: { question: 'x', matched: {}, said: ['Nothing'] } }))).toBe(false);
  });

  it('counts each value given the other attributes\' choices, not its own', () => {
    const [s, l] = filterGroups(objects, by([token('state:Status', 'open')]));
    expect(s.values.map((v) => v.count)).toEqual([2, 1, 1]);
    expect(l.values.map((v) => v.count)).toEqual([1, 1]);
    expect(chosenValues(by([token('state:Status', 'open')])).map((v) => v.label)).toEqual(['Status: open']);
  });

  it('names the objects by their type, or as objects when there are several types', () => {
    expect(pluralOf(objects)).toBe('data queries');
    expect(shownOf(1, objects)).toBe('1 of 4 data queries');
    expect(pluralOf([...objects, object(5, 'open', 'urn:Other')])).toBe('objects');
  });

  it('reads an answer: only listed objects narrow the list, and nothing found leaves it as it was', () => {
    const answer = (cited: ObjectSummary[], state = 'answered') => askedOf('q', { question: 'q', answer: { status: state, text: 'Two.\nLines.', cited, model: 'm', lookedAt: 3 } } as never, objects);
    expect([...answer([objects[0], object(9, 'open')]).found!]).toEqual(['urn:1']);
    expect(answer([objects[0]]).said).toEqual(['Two.', 'Lines.']);
    expect(answer([]).found).toBeUndefined();
    expect(answer([objects[0]], 'needs more').found).toBeUndefined();
  });
});

describe('the list view', () => {
  const view = (narrowing: Narrowing, extra = {}) => buildTypeView('Data Queries', objects, { controls: { ...NO_CONTROLS, narrowing, ...extra } });
  it('is a valid view, narrowed, asked or empty, and says what it is narrowed by', () => {
    const asked = { question: 'late', found: new Set(['urn:1']), matched: { 'urn:1': 'Matched: late' }, said: ['One is late.'], by: 'Answered by m.' };
    for (const mode of ['cards', 'list']) {
      const drawn = view(by([token('state:Status', 'open')], { asked }), { mode });
      expect(validateView(drawn)).toEqual({ valid: true, errors: [] });
      const said = JSON.stringify(drawn);
      for (const words of ['1 of 4 data queries', 'Status: open', '“late”', 'One is late.', 'Answered by m.', 'Clear all', 'Ask about these data queries']) expect(said).toContain(words);
      expect(said).not.toContain('Query 2');
    }
    const none = JSON.stringify(view(by([token('state:Status', 'closed'), token('link:site', 'a')])));
    expect(none).toContain('None of these data queries has all of that.');
    expect(none).toContain('Status: closed');
  });

  it('steps aside while objects are chosen, and offers no Filter when the objects share nothing', () => {
    expect(JSON.stringify(view(by([]), { selecting: true, selected: new Set(['urn:1']) }))).not.toContain('Ask about these');
    const plain = JSON.stringify(view({ ...by([]), attributes: [] }));
    expect(plain).not.toContain('"Filter"');
    expect(plain).toContain('Ask about these');
  });
});
