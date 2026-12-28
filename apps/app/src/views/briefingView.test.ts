import { describe, expect, it, vi } from 'vitest';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { validateView } from '@pablo/pack-patternfly/validateView';
import { withSeed } from '@pablo/core/test/lifeSciences';
import { NS } from '@pablo/core/ontology/ontology';
import type { BriefingFigure, BriefingView } from '../data/client';
import { briefingTiers, figureOf, figureTab } from './briefingView';
import { buildObjectView, type BriefingState, OBJECT_TAB_FIELD } from './objectView';

vi.setConfig({ testTimeout: 30_000 });

// The briefing that opens the overview (design system spec 4.4, The briefing; 5.1, Figures).
const ben = { person: `${NS.d}person-ben` };
const now = () => new Date('2026-12-28T12:00:00Z');
const none = { shown: [], more: [] };
const briefing = (over: Partial<BriefingView>): BriefingView => ({ briefings: [], verdict: { sentence: 'Nothing here waits for you.' }, yourMove: { mine: [], held: [] }, vitalSigns: none, shape: none, specifics: none, ...over });
const drawn = (b: BriefingView): ViewNode => ({ component: 'Stack', children: briefingTiers(b, OBJECT_TAB_FIELD).map((n) => ({ component: 'StackItem', children: [n] })) });
const errors = (root: ViewNode) => validateView({ pattern: 'object', because: 'test', root }).errors;
const figure = (over: Partial<BriefingFigure>): BriefingFigure => ({ key: 'a', label: 'Work', comment: 'What it counts.', reading: 'count', opens: true, ...over });

describe('the briefing', () => {
  it('opens the overview as a valid view from a real reading, and the details follow it', async () => {
    const gateway = withSeed([], { now });
    const view = buildObjectView(gateway.read(ben, 'ST-01'), { briefing: { view: (await gateway.brief(ben, 'ST-01'))! } });
    expect(validateView(view).errors).toEqual([]);
    const json = JSON.stringify(view);
    const order = ['10 overdue visits.', 'Your move', 'Vital signs', 'Where is the unverified data?', 'Which queries are open?', 'Why this overview', '"Details"'].map((s) => json.indexOf(s));
    expect(order.every((at, i) => at > (order[i - 1] ?? -1))).toBe(true);
  });

  it('never keeps the object waiting, and says plainly when it cannot be read', () => {
    const view = withSeed().read(ben, 'ST-01');
    const at = (b: BriefingState) => JSON.stringify(buildObjectView(view, { briefing: b }));
    expect(at({})).not.toContain('Reading the briefing');
    expect(at({ slow: true })).toMatch(/Reading the briefing.*"Details"/);
    expect(at({ refused: ['Out of reach'] })).toMatch(/The briefing cannot be shown.*Out of reach.*"Details"/);
    expect(at({ view: null })).toContain('"Details"');
  });

  it('shows what is past a tier’s limit behind a count, and six parts of a spread before the rest', () => {
    const parts = Array.from({ length: 9 }, (_, i) => ({ key: `p${i}`, label: `Part ${i}`, count: 9 - i }));
    const root = drawn(
      briefing({
        vitalSigns: { shown: [figure({ count: 2 })], more: [figure({ key: 'b', label: 'Later', count: 1 })] },
        shape: { shown: [figure({ key: 's', reading: 'spread', parts, count: 45 })], more: [] },
      }),
    );
    expect(errors(root)).toEqual([]);
    const json = JSON.stringify(root);
    expect(json).toContain('"Show 1 more vital sign"');
    expect(json).toContain('And 3 more');
    expect(json).not.toContain('"Part 6 3"');
  });

  it('says a number nobody has recorded, never a zero, and opens nothing for it', () => {
    const unrecorded = figure({ count: undefined, opens: false, reading: 'share', whole: { count: 240, label: 'Planned enrollment' } });
    const root = drawn(briefing({ vitalSigns: { shown: [unrecorded], more: [] }, shape: { shown: [unrecorded], more: [] } }));
    expect(errors(root)).toEqual([]);
    expect(JSON.stringify(root)).toMatch(/not recorded yet.*Not recorded yet/);
    expect(JSON.stringify(root)).not.toContain('"fills"');
  });

  it('names a figure, or one part of it, in the panel’s field', () => {
    expect(figureOf(figureTab('a'))).toEqual({ key: 'a' });
    expect(figureOf(figureTab('a', 'open'))).toEqual({ key: 'a', part: 'open' });
    expect(figureOf('overview')).toBeUndefined();
  });
});
