import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { validateView } from '@pablo/pack-patternfly/validateView';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import type { BriefingDraft, ObjectSummary, OverviewAuthoring, OverviewPreview } from '../data/client';
import { briefingTiers, PROPOSE_OVERVIEW } from './briefingView';
import { answered, CHANGES, inTier, moved, pathValue, TIER_READINGS, withNew, without } from './overviewDraft';
import { buildOverviewEditor, buildProposedOverview, mayBeSent, questionValues, still, type OverviewEditorState } from './overviewView';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

// Changing an overview (platform spec 3.3, Briefings; design system spec 4.4, Changing an overview).
const ben = { person: `${NS.d}person-ben` };
const ls = (n: string) => `${NS.ls}${n}`;
let authoring: OverviewAuthoring;
let site: OverviewAuthoring;
let preview: OverviewPreview;
let objects: ObjectSummary[];
beforeAll(async () => {
  const g = withSeed([], { now: () => new Date('2026-12-28T12:00:00Z') });
  authoring = g.overviewAuthoring(ben, 'ST-01');
  site = g.overviewAuthoring(ben, 'SITE-1');
  preview = await g.previewOverview(ben, 'ST-01', authoring.start);
  objects = g.find(ben, ls('Study'));
});
const state = (over: Partial<OverviewEditorState> = {}): OverviewEditorState => ({ authoring, draft: authoring.start, objects, on: objects[0].iri, show: 'draft', preview: { status: 'ready' }, seen: { draft: authoring.start, preview }, changed: false, ...over });
const nodes = (n: ViewNode): ViewNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
const said = (s: OverviewEditorState) => JSON.stringify(buildOverviewEditor(s));
const button = (s: OverviewEditorState, label: string) => nodes(buildOverviewEditor(s).root).find((n) => n.component === 'Button' && n.props?.label === label);

describe('the draft, changed by hand', () => {
  it('moves a question within its tier, takes one out, and leaves the others the same', () => {
    const d = authoring.start;
    const [first, second] = inTier(d, 'vitalSigns');
    const down = moved(d, first.index, 1);
    expect(inTier(down, 'vitalSigns').slice(0, 2).map((x) => x.question)).toEqual([second.question, first.question]);
    expect(moved(d, first.index, -1)).toBe(d);
    expect(without(d, first.index).questions).toHaveLength(d.questions.length - 1);
    expect(without(d, first.index).questions[0]).toBe(d.questions[1]);
  });

  it('takes away a choice that no longer fits, so a question never keeps what its reading does not use', () => {
    const { material } = authoring;
    const { draft, index } = withNew({ ...authoring.start, questions: [] }, 'shape');
    let q = answered(draft.questions[index], 'reading', 'spread', material);
    q = answered(q, 'what', `type ${ls('AdverseEvent')}`, material);
    const type = material.types.find((t) => t.iri === ls('AdverseEvent'))!;
    q = answered(q, 'spreadBy', pathValue(type.spreads[0].steps), material);
    expect(q).toMatchObject({ reading: 'spread', type: ls('AdverseEvent'), spreadBy: type.spreads[0].steps });
    expect(answered(q, 'what', `type ${ls('Visit')}`, material).spreadBy).toBeUndefined();
    const overTime = answered(q, 'reading', 'overTime', material);
    expect(overTime).toMatchObject({ type: ls('AdverseEvent'), period: 'month' });
    expect(overTime.spreadBy).toBeUndefined();
    const dated = answered(answered(overTime, 'changedTo', 'https://x.org/a https://x.org/b', material), 'countedBy', 'https://x.org/date', material);
    expect(dated).toMatchObject({ onDate: 'https://x.org/date' });
    expect(dated.changedTo).toBeUndefined();
    expect(answered(dated, 'countedBy', CHANGES, material).onDate).toBeUndefined();
  });

  it('names a question for the metric chosen until the person names it', () => {
    const { material } = authoring;
    const [one, two] = material.metrics;
    const { draft } = withNew({ ...authoring.start, questions: [] }, 'vitalSigns');
    const q = answered(answered(draft.questions[0], 'reading', 'metric', material), 'metric', one.iri, material);
    expect(q.label).toBe(one.label);
    expect(answered(q, 'metric', two.iri, material).label).toBe(two.label);
    expect(answered(answered(q, 'label', 'Mine', material), 'metric', two.iri, material).label).toBe('Mine');
  });
});

describe('the dialog', () => {
  it('is a valid view closed, and with every kind of question open', () => {
    expect(validateView(buildOverviewEditor(state())).errors).toEqual([]);
    for (const a of [authoring, site]) {
      for (const tier of ['vitalSigns', 'shape', 'specifics'] as const) {
        for (const reading of TIER_READINGS[tier]) {
          const added = withNew({ ...a.start, questions: [] }, tier);
          let q = answered(added.draft.questions[0], 'reading', reading, a.material);
          for (const type of [undefined, a.material.types[0]]) {
            if (type) q = answered(q, 'what', `type ${type.iri}`, a.material);
            const draft: BriefingDraft = { ...added.draft, questions: [q] };
            const view = buildOverviewEditor(state({ authoring: a, draft, open: 0 }));
            expect(validateView(view).errors, `${tier} ${reading}`).toEqual([]);
            // Every field shown has a value, so none is left to the browser.
            const values = questionValues(q);
            for (const n of nodes(view.root)) if (n.field?.startsWith('overviewQuestion')) expect(values, n.field).toHaveProperty([n.field]);
          }
        }
      }
    }
  });

  it('keeps the fields where they are when a problem or a failure is told, so typing is never interrupted', () => {
    const at = (s: OverviewEditorState) => {
      const find = (n: ViewNode, path: string): string | undefined => (n.field === 'overviewQuestionlabel' ? path : (n.children ?? []).map((c, i) => find(c, `${path}/${i}`)).find(Boolean));
      return find(buildOverviewEditor(s).root, '');
    };
    const wrong: OverviewPreview = { ...preview, problems: { draft: ['x'], questions: authoring.start.questions.map(() => ['It reads nothing']) } };
    const where = at(state({ open: 0 }));
    expect(where).toBeDefined();
    expect(at(state({ open: 0, seen: { draft: authoring.start, preview: wrong }, failed: { title: 'No', reasons: ['Why'] }, moved: true, objects: [] }))).toBe(where);
    expect(validateView(buildOverviewEditor(state({ objects: [] }))).errors).toEqual([]);
  });

  it('says a problem beside its question, and cannot be sent with one', () => {
    const draft = { ...authoring.start, guidance: 'Another.' };
    const passes = state({ draft, changed: true, authoring: { ...authoring, sending: { approvers: ['Marcus Bell'], appliers: ['Noor Rahman'], blocked: [] } }, seen: { draft, preview } });
    expect(mayBeSent(passes)).toBe(true);
    const wrong: OverviewPreview = { ...preview, problems: { draft: [], questions: draft.questions.map((_, i) => (i === 1 ? ['It reads nothing'] : [])) } };
    const failing = { ...passes, seen: { draft, preview: wrong } };
    expect(mayBeSent(failing)).toBe(false);
    expect(said(failing)).toContain('It reads nothing');
    // What was wrong with a question is not said of the one that took its place.
    expect(said({ ...failing, draft: without(draft, 1) })).not.toContain('It reads nothing');
    for (const over of [{ changed: false }, { moved: true }, { asking: 'draft' as const }, { sending: true }, { preview: { status: 'checking' as const } }, { draft: { ...draft } }]) expect(mayBeSent({ ...passes, ...over })).toBe(false);
  });

  it('offers a model only where one is connected, and marks what it drafted', () => {
    expect(said(state({ open: 0 }))).not.toMatch(/AI/);
    const drafts = { ...authoring, drafts: true };
    expect(button(state({ authoring: drafts, asking: 'draft' }), 'Draft with AI')?.props).toMatchObject({ isDisabled: true, isLoading: true });
    const drafted = state({ authoring: drafts, open: 0, hasEarlier: true, drafted: { model: 'a-model', leftOut: [{ label: 'Invented', problems: ['It names Unicorn'] }] } });
    expect(validateView(buildOverviewEditor(drafted)).errors).toEqual([]);
    expect(said(drafted)).toMatch(/Drafted by a-model.*Drafted by AI.*Invented: It names Unicorn/);
    expect(button(drafted, 'Change it with AI')).toBeDefined();
    expect(button(drafted, 'Go back to what I had')).toBeDefined();
  });

  it('names what the draft asks and the preview does not show, so an owner never takes it for the whole', () => {
    expect(said(state())).not.toContain('Not shown here');
    const seen = { draft: authoring.start, preview: { ...preview, draft: { ...preview.draft, shape: { shown: preview.draft.shape.shown.slice(1), more: [] } } } };
    expect(said(state({ seen }))).toContain(`Not shown here: ${preview.draft.shape.shown[0].label}.`);
    expect(said(state({ seen, show: 'now' }))).not.toContain('Not shown here');
  });

  it('draws the overview with nothing in it to choose', () => {
    const drawn = still({ component: 'Stack', children: briefingTiers(preview.draft, 'x').map((n) => ({ component: 'StackItem', children: [n] })) });
    expect(nodes(drawn).filter((n) => n.fills || n.opens)).toEqual([]);
    expect(nodes(drawn).filter((n) => n.component === 'Content' && n.props?.chartColor).length).toBeGreaterThan(0);
    expect(validateView({ pattern: 'object', because: 'test', root: drawn }).errors).toEqual([]);
  });

  it('shows an owner what a change set would give, as a valid view', () => {
    const draft = { ...authoring.start, questions: authoring.start.questions.map((q, i) => ({ ...q, why: i ? '' : 'It stops the lock.' })) };
    const view = buildProposedOverview({ draft, typeLabel: 'Study', pluralLabel: 'Studies', roleLabel: 'Clinical Data Manager', objects }, { on: objects[0].iri, show: 'draft', seen: preview, preview: { status: 'ready' } });
    expect(validateView(view).errors).toEqual([]);
    expect(JSON.stringify(view)).toContain('It stops the lock.');
  });
});

it('offers the change where the overview explains itself, only to whoever may make it', () => {
  const offered = (b = preview.draft) => briefingTiers(b, 'x', 'https://x.org/1').flatMap(nodes).filter((n) => n.action?.method === PROPOSE_OVERVIEW);
  expect(offered()).toEqual([]);
  expect(offered({ ...preview.draft, mayChange: true })).toHaveLength(1);
});

describe('how it is used', () => {
  const [first, second] = [0, 1].map((i) => inTier(authoringOf(), 'vitalSigns')[i]);
  function authoringOf(): BriefingDraft { return { type: 't', role: 'r', guidance: '', questions: ['One', 'Two'].map((label) => ({ tier: 'vitalSigns' as const, label, comment: '', why: '', reading: 'count' as const })) }; }
  const use = {
    visits: 9, asked: 4,
    figures: [{ key: 'a', label: 'One', shown: 6, opened: 2 }, { key: 'b', label: 'Two', shown: 1, opened: 0 }, { key: 'c', label: 'Gone', shown: 9, opened: 1 }, { key: 'd', label: 'Not there', shown: 0, opened: 0 }],
    about: [{ type: 'x', pluralLabel: 'Adverse Events', visits: 3 }, { type: 'y', pluralLabel: 'Sites', visits: 1 }],
  };
  const used = (questions = [first.question, second.question]) => state({ authoring: { ...authoring, use }, draft: { ...authoring.start, questions } });

  it('says beside each question how often it was opened, and once above them the rest', () => {
    const view = buildOverviewEditor(used());
    expect(validateView(view).errors).toEqual([]);
    const words = JSON.stringify(view);
    expect(words).toContain('Opened in 2 of 6 visits');
    expect(words).toContain('Never opened in 1 visit');
    expect(words).toContain('Used in 9 visits by three people or more. In 4 of them, someone went on to ask about it, and the answers drew on adverse events (3) and sites (1).');
    expect(words).toContain('Gone: opened in 1 of 9 visits');
    expect(words).not.toContain('Not there');
  });

  it('keeps what a question was, once it is reworded, among the rest', () => {
    const words = said(used([{ ...first.question, label: 'Another' }, second.question]));
    expect(words).toContain('One: opened in 2 of 6 visits');
    expect(words.match(/Opened in/g)).toBeNull();
  });

  it('says when there will be counts, and what is never counted, until there are', () => {
    expect(said(state())).toContain('is counted once three people have read it, and never for one person.');
  });
});
