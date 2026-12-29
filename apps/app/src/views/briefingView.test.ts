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

  it('says an amount as its total or its middle, over how many, with its thousands parted', () => {
    const claims = { reading: 'amount' as const, typeLabel: 'Claim', pluralLabel: 'Claims' };
    const root = drawn(
      briefing({
        vitalSigns: {
          shown: [
            figure({ ...claims, key: 't', label: 'Claim amount', count: 12, amount: { total: 67200.5 } }),
            figure({ ...claims, key: 'm', label: 'Claim age', count: 1, amount: { lowest: 1000, middle: 2500, highest: 9400, unit: 'days' } }),
            figure({ key: 'o', label: 'Amount', reading: 'amount', count: 1, opens: false, amount: { total: 4200 } }),
          ],
          more: [],
        },
      }),
    );
    expect(errors(root)).toEqual([]);
    const json = JSON.stringify(root);
    for (const words of ['"67,200.5"', 'in total, across 12 claims', '"2,500 days"', 'middle of 1 claim, from 1,000 to 9,400', '"4,200"']) expect(json).toContain(words);
    // Its own amount counts nothing, so it opens nothing and says nothing beneath.
    expect(json).not.toContain('1 object');
    expect(json).not.toContain(figureTab('o'));
  });

  it('says a number nobody has recorded, never a zero, and opens nothing for it', () => {
    const unrecorded = figure({ count: undefined, opens: false, reading: 'share', whole: { count: 240, label: 'Planned enrollment' } });
    const root = drawn(briefing({ vitalSigns: { shown: [unrecorded], more: [] }, shape: { shown: [unrecorded], more: [] } }));
    expect(errors(root)).toEqual([]);
    expect(JSON.stringify(root)).toMatch(/not recorded yet.*Not recorded yet/);
    expect(JSON.stringify(root)).not.toContain('"fills"');
  });

  it('draws what moves along and what changed over time: whose step it is, the date behind a number of days, and a bar for each period', () => {
    const weeks = [['2026-12-14', 'Week of Dec 14', 2], ['2026-12-21', 'Week of Dec 21', 0], ['2026-12-28', 'Week of Dec 28', 1]].map(([key, label, count]) => ({ key, label, count }) as { key: string; label: string; count: number });
    const at = (parts: typeof weeks) =>
      drawn(
        briefing({
          yourMove: { next: [{ label: 'Answer query', mine: false, roles: ['Reviewer', 'Lead'] }, { label: 'Close query', mine: true, roles: [] }, { label: 'Sign', mine: false, roles: [] }], mine: [], held: [] },
          vitalSigns: { shown: [figure({ label: 'Days overdue', reading: 'days', opens: false, count: 3, health: 'at risk', on: { label: 'was due', date: '2026-12-25' } })], more: [] },
          shape: { shown: [figure({ key: 't', reading: 'overTime', period: 'week', ordered: true, parts, count: 3 })], more: [] },
        }),
      );
    const root = at(weeks);
    expect(errors(root)).toEqual([]);
    const json = JSON.stringify(root);
    expect(json).toMatch(/Answer query waits for the Reviewer or Lead\..*Close query is yours to do now\..*nobody holds a role/);
    expect(json).toContain('was due Dec 25, 2026');
    expect(json).toContain('"ChartBar"');
    expect(json).toContain('"Week of Dec 14 2"');
    expect(json).not.toContain('"Week of Dec 21 0"');
    // Fewer than three periods are given in words.
    expect(JSON.stringify(at(weeks.slice(0, 2)))).not.toContain('"ChartBar"');
  });

  it('marks a sentence a model worded, holds its place while one may come, and says where it explains itself which it is', () => {
    const at = (verdict: Partial<BriefingView['verdict']>) => drawn(briefing({ verdict: { health: 'watch', sentence: 'Three things.', ...verdict } }));
    const [rules, coming, worded, failed] = [at({}), at({ mayBeWorded: true }), at({ model: 'm-1' }), at({ reason: 'The model could not word it.' })];
    for (const root of [rules, coming, worded, failed]) expect(errors(root)).toEqual([]);
    const text = [rules, coming, worded, failed].map((r) => JSON.stringify(r));
    expect(text.map((t) => t.includes('"holdsLines":2'))).toEqual([false, true, true, false]);
    expect(text.map((t) => t.includes('Worded by AI'))).toEqual([false, false, true, false]);
    expect(text[2]).toContain('worded by m-1 from the figures below it');
    expect(text[3]).toContain('The model could not word it.');
  });

  it('names a figure, or one part of it, in the panel’s field', () => {
    expect(figureOf(figureTab('a'))).toEqual({ key: 'a' });
    expect(figureOf(figureTab('a', 'open'))).toEqual({ key: 'a', part: 'open' });
    expect(figureOf('overview')).toBeUndefined();
  });
});
