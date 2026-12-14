import type { ViewNode } from '@tapestry/pack-patternfly/catalog';
import { describe, expect, it } from 'vitest';
import { validateView } from '@tapestry/pack-patternfly/validateView';
import type { AskResult, MethodOption, RunView, SearchResult, ToDoItem } from '../data/client';
import { answeringView, buildAnswerView, buildSearchView, buildSummary, buildTodoView, buildTypeView, loadingView, loadingWith, matchesFilter } from './orientView';

const object = { iri: 'urn:x', identifier: 'SUB-1', type: 'urn:t', typeLabel: 'Submission', title: 'A Submission title', pluralLabel: 'Submissions', state: { Status: 'draft', Deadline: 'on track' } };
const chloe = { name: 'Chloé Martin', roles: 'Drug Safety Physician' };
const outcome: ViewNode = { component: 'Alert', props: { variant: 'success', title: 'Triage done on SC-004', isInline: true, component: 'p' } };
const ben = { name: 'Ben Okafor', roles: 'Clinical Data Manager' };
const items: ToDoItem[] = [
  { object, tasks: [{ method: 'urn:m', label: 'Send for review', archetype: { archetype: 'urn:a', label: 'Fill in' } }], actions: [], urgency: 0, deadline: '2026-11-17' },
  { object: { ...object, identifier: 'B-002', typeLabel: 'Batch', state: { Quality: 'pending' } }, tasks: [], actions: [{ method: 'urn:q', label: 'Quarantine batch', archetype: { archetype: 'urn:a', label: 'Fill in' } }], urgency: 3 },
];

describe('Orient views are valid view specs drawn only from the catalog (design system 4.3)', () => {
  it.each([
    ['To do', buildTodoView(items, chloe)],
    ['an empty To do', buildTodoView([], ben)],
    ['a list of objects', buildTypeView('Submissions', [object])],
    ['an empty list', buildTypeView('CAPAs', [])],
    ['loading', loadingView],
    ['loading again, with an outcome', loadingWith(outcome)],
    ['working on an answer', answeringView('why is AE-003 not reported?')],
    ['working on an answer, with an outcome', answeringView('why is AE-003 not reported?', outcome)],
  ])('%s', (_name, view) => {
    expect(validateView(view).errors).toEqual([]);
  });

  it('shows the outcome at once, above the Spinner, while the view loads again (platform spec 5.4, Never in the way)', () => {
    for (const view of [loadingWith(outcome), answeringView('why is AE-003 not reported?', outcome)]) {
      const json = JSON.stringify(view.root);
      expect(json).toContain('Triage done on SC-004');
      expect(json.indexOf('Triage done on SC-004')).toBeLessThan(json.indexOf('"Spinner"'));
    }
    // With no outcome, the view loading again is the plain Spinner.
    expect(loadingWith(undefined)).toBe(loadingView);
  });

  it('shows tasks whose pattern is not built yet as text, not as buttons', () => {
    // No method in the life sciences domain uses Choose an object yet, so its pattern is not built.
    const choose = [{ ...items[0], tasks: [{ method: 'urn:s', label: 'Plan a study', archetype: { archetype: 'urn:a', label: 'Step by step' } }] }];
    const json = JSON.stringify(buildTodoView(choose, { name: 'Dev Raman', roles: 'Drug Safety Physician' }));
    expect(json).toContain('Plan a study (Step by step, coming soon)');
    // No method button: only the list bar's own controls.
    expect(json).not.toContain('"action":');
  });

  it('says what is waiting, and what can be done on an urgent object', () => {
    const json = JSON.stringify(buildTodoView(items, chloe));
    expect(json).toContain('"label":"Waiting for you:"');
    expect(json).toContain('{"component":"Button","props":{"label":"Send for review","variant":"primary","size":"sm"},"action":{"method":"urn:m","target":"urn:x"}}');
    expect(json).toContain('"label":"You can:"');
    expect(json).toContain('"label":"Quarantine batch","variant":"secondary"');
    expect(json).toContain('"label":"Urgent","status":"danger"');
  });

  const product = { iri: 'urn:p', identifier: 'P-101', type: 'urn:Product', typeLabel: 'Product', title: 'A Product title', pluralLabel: 'Products', state: { Status: 'investigational' } };
  const detect: MethodOption = { method: 'urn:detect', label: 'Run signal detection', available: true, blocks: [], archetype: { archetype: 'urn:a', label: 'Start and track' } };
  const blocked: MethodOption = { ...detect, method: 'urn:x', label: 'Withdraw', available: false, blocks: ['No'] };
  const run: RunView = {
    run: 'urn:run/1', method: 'urn:detect', methodLabel: 'Run signal detection', object: 'urn:p', objectIdentifier: 'P-101', status: 'running', progress: 0.5,
    startedBy: 'urn:c', startedByName: 'Chloé Martin', startedAt: '2026-11-11T10:00:00Z', created: [],
  };

  it('offers on an object list the methods the person can run now, and shows runs in progress (design system 4.3)', () => {
    const view = buildTypeView('Products', [product], { methods: new Map([['urn:p', [detect, blocked]]]), runs: [run] });
    expect(validateView(view).errors).toEqual([]);
    const json = JSON.stringify(view);
    expect(json).toContain('"label":"You can:"');
    expect(json).toContain('{"component":"Button","props":{"label":"Run signal detection","variant":"secondary","size":"sm"},"action":{"method":"urn:detect","target":"urn:p"}}');
    expect(json).not.toContain('Withdraw');
    expect(json).toContain('{"component":"Label","props":{"label":"Run signal detection: running","status":"info"}}');
  });

  it('shows no run label once the run has ended', () => {
    const json = JSON.stringify(buildTodoView([{ ...items[0], object: product }], chloe, undefined, [{ ...run, status: 'succeeded' }]));
    expect(json).not.toContain('Run signal detection: running');
  });
});

describe('the To do summary (design system spec 4.3)', () => {
  const today = new Date('2026-11-12T09:00:00Z');
  const lifecycle = (stage: string, position: number, stages: string[]) => ({ dimension: 'Workflow', stage, position, stages });
  const WF = ['received', 'triaged', 'assessed', 'reported', 'closed'];
  const caseItem = (id: string, position: number, extra: Partial<ToDoItem> = {}): ToDoItem => ({
    object: { iri: `urn:${id}`, identifier: id, type: 'urn:SafetyCase', typeLabel: 'Safety Case', title: 'A Safety Case title', pluralLabel: 'Safety Cases', state: {}, lifecycle: lifecycle(WF[position], position, WF) },
    tasks: [{ method: 'urn:m', label: 'Triage', archetype: { archetype: 'urn:a', label: 'Fill in' } }],
    actions: [],
    urgency: 0,
    ...extra,
  });
  const sub: ToDoItem = {
    ...caseItem('SUB-1', 0, { deadline: '2026-11-17' }),
    object: { iri: 'urn:SUB-1', identifier: 'SUB-1', type: 'urn:Submission', typeLabel: 'Submission', title: 'A Submission title', pluralLabel: 'Submissions', state: {}, lifecycle: lifecycle('draft', 0, ['draft', 'in review', 'submitted', 'acknowledged']) },
  };
  const items = [sub, caseItem('SC-1', 0), caseItem('SC-2', 0, { urgency: 3 }), caseItem('SC-3', 2), caseItem('SC-4', 1, { deadline: '2026-11-10' })];

  it('counts urgent, due within 7 days and overdue; overdue is not also due', () => {
    expect(items.filter((i) => matchesFilter(i, 'urgent', today)).map((i) => i.object.identifier)).toEqual(['SC-2']);
    expect(items.filter((i) => matchesFilter(i, 'due', today)).map((i) => i.object.identifier)).toEqual(['SUB-1']);
    expect(items.filter((i) => matchesFilter(i, 'overdue', today)).map((i) => i.object.identifier)).toEqual(['SC-4']);
    expect(items.filter((i) => matchesFilter(i, 'all', today))).toHaveLength(5);
    // Today and seven days on are both due; eight days on is not.
    expect(matchesFilter({ ...sub, deadline: '2026-11-12' }, 'due', today)).toBe(true);
    expect(matchesFilter({ ...sub, deadline: '2026-11-19' }, 'due', today)).toBe(true);
    expect(matchesFilter({ ...sub, deadline: '2026-11-20' }, 'due', today)).toBe(false);
  });

  it('is a valid view spec with four selectable count tiles bound to the filter', () => {
    const view = buildTodoView(items, chloe, undefined, [], { today });
    expect(validateView(view).errors).toEqual([]);
    const json = JSON.stringify(view);
    for (const [value, title, count] of [['all', 'Waiting', 5], ['urgent', 'Urgent', 1], ['due', 'Due within 7 days', 1], ['overdue', 'Overdue', 1]]) {
      expect(json).toContain(`"props":{"isSelectable":true,"value":"${value}","isFullHeight":true,"isCompact":true},"field":"todoFilter","children":[{"component":"CardTitle","props":{"label":"${title}","component":"h3"}},{"component":"CardBody","children":[{"component":"Content","props":{"label":"${count}","isEditorial":true}}]}]`);
    }
  });

  it('narrows the cards to the chosen count, and says so when nothing matches', () => {
    const urgent = JSON.stringify(buildTodoView(items, chloe, undefined, [], { today, filter: 'urgent' }));
    expect(urgent).toContain('"label":"SC-2","component":"small","isSubtle":true');
    expect(urgent).not.toContain('"label":"SC-1","component":"small","isSubtle":true');
    // The counts stay those of every item.
    expect(urgent).toContain('"label":"Waiting","component":"h3"}},{"component":"CardBody","children":[{"component":"Content","props":{"label":"5"');
    const none = JSON.stringify(buildTodoView([caseItem('SC-1', 0)], chloe, undefined, [], { today, filter: 'overdue' }));
    expect(none).toContain('Nothing matches. Choose Waiting to see every item.');
  });

  it('is only the count tiles: no chart of work by type and stage', () => {
    const summary = buildSummary(items, today);
    expect(summary).toHaveLength(1);
    expect(JSON.stringify(summary)).not.toContain('"component":"Chart"');
  });

  it('labels a deadline already past as overdue, a danger, and one to come as due, a warning', () => {
    const json = JSON.stringify(buildTodoView(items, chloe, undefined, [], { today }));
    expect(json).toContain('{"component":"Label","props":{"label":"Overdue since Nov 10, 2026","status":"danger"}}');
    expect(json).toContain('{"component":"Label","props":{"label":"Due Nov 17, 2026","status":"warning"}}');
  });

  it('leads each card with its title under the type’s name, as plain text, in any list; the identifier quiet at that line’s end', () => {
    const json = JSON.stringify(buildTodoView(items, chloe, undefined, [], { today }));
    // To do holds several types: the type's name is plain text above the title, never a link: choosing the card anywhere opens it.
    expect(json).toContain('"children":[{"component":"Content","props":{"label":"Safety Case","component":"small"}},{"component":"Content","props":{"label":"SC-2","component":"small","isSubtle":true}}]');
    expect(json).not.toContain('"lists"');
    // The identifier is quiet, at the end of that line, and no longer the card's first and only eyebrow.
    expect(json).toContain('"label":"SC-2","component":"small","isSubtle":true');
    expect(json).not.toContain('SC-2 · Safety Case');
    // A list of one type names the type on every card too, as an indicator of what kind of object it is.
    const oneType = JSON.stringify(buildTypeView('Safety Cases', items.filter((i) => i.object.type === 'urn:SafetyCase').map((i) => i.object)));
    expect(oneType).toContain('"children":[{"component":"Content","props":{"label":"Safety Case","component":"small"}},{"component":"Content","props":{"label":"SC-2","component":"small","isSubtle":true}}]');
    expect(oneType).not.toContain('"lists"');
    expect(oneType).toContain('"label":"SC-2","component":"small","isSubtle":true');
  });

  // Anticipation first: the methods the platform expects come first, then Ask about this (design system spec 4.1).
  const nodes = (n: ViewNode): ViewNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
  const cardOf = (view: ViewNode, identifier: string) =>
    nodes(view).find((n) => n.component === 'Card' && JSON.stringify(n).includes(`"label":"${identifier}","component":"small","isSubtle":true`))!;
  const buttonsOf = (card: ViewNode) =>
    // The method buttons and Ask; a type's name linking to its list is not one of them.
    nodes(card).filter((n) => n.component === 'Button' && !n.lists).map((n) => (n.asks ? 'Ask' : (n.props as { label: string }).label));

  it('puts Ask about this last in the row of method buttons, not in the header', () => {
    const card = cardOf(buildTodoView(items, chloe, undefined, [], { today }).root, 'SC-2');
    expect(buttonsOf(card)).toEqual(['Triage', 'Ask']);
    const row = nodes(card).find((n) => n.component === 'Flex' && n.children?.some((c) => c.asks))!;
    expect(row.children?.map((c) => (c.asks ? 'Ask' : (c.props as { label: string }).label))).toEqual(['Triage', 'Ask']);
    expect(nodes(nodes(card).find((n) => n.component === 'CardHeader')!).some((n) => n.asks)).toBe(false);
  });

  it('gives a card with no method buttons its Ask about this alone, at the foot of its body', () => {
    const notBuilt = [{ ...items[0], tasks: [{ method: 'urn:s', label: 'Plan a study', archetype: { archetype: 'urn:a', label: 'Step by step' } }] }];
    const card = cardOf(buildTodoView(notBuilt, chloe, undefined, [], { today }).root, 'SUB-1');
    expect(buttonsOf(card)).toEqual(['Ask']);
    const body = nodes(card).find((n) => n.component === 'Stack')!;
    expect(nodes(body.children!.at(-1)!).some((n) => n.asks === 'urn:SUB-1')).toBe(true);
  });

  it('has no summary when nothing is waiting', () => {
    expect(JSON.stringify(buildTodoView([], ben))).not.toContain('Your work');
  });
});

describe('the search page (design system spec 4.1, Search)', () => {
  const ae = { iri: 'urn:AE-005', identifier: 'AE-005', type: 'urn:AE', typeLabel: 'Adverse Event', title: 'A Adverse Event title', pluralLabel: 'Adverse Events', state: { Seriousness: 'serious' } };
  const result: SearchResult = {
    query: 'serious adverse events PT-09 pneumonia',
    interpretation: {
      types: [{ type: 'urn:AE', label: 'Adverse Event' }],
      states: [{ dimension: 'urn:d', dimensionLabel: 'Seriousness', type: 'urn:AE', value: 'urn:v', label: 'serious' }],
      identifiers: [{ iri: 'urn:PT-09', identifier: 'PT-09' }],
      words: ['pneumonia'],
      mine: false,
    },
    results: [{ object: ae, matched: ['Linked to PT-09', 'Type: Adverse Event', 'Seriousness: serious', 'verbatim term: Fever and cough'] }],
    total: 1,
    understoodBy: { ontology: true },
  };
  const verify: MethodOption = { method: 'urn:verify', label: 'Verify adverse event', available: true, blocks: [], archetype: { archetype: 'urn:a', label: 'Confirm' } };

  it('says how the query was understood, and why each object matched, with its methods', () => {
    const view = buildSearchView(result, { methods: new Map([['urn:AE-005', [verify]]]) });
    expect(validateView(view).errors).toEqual([]);
    const json = JSON.stringify(view);
    expect(json).toContain('1 match for “serious adverse events PT-09 pneumonia”');
    for (const chip of ['Type: Adverse Event', 'Seriousness: serious', 'Linked to PT-09', 'Words: pneumonia']) expect(json).toContain(`"label":"${chip}","color":"blue"`);
    expect(json).toContain('Matched: Linked to PT-09 · Type: Adverse Event · Seriousness: serious · verbatim term: Fever and cough');
    expect(json).toContain('"label":"Verify adverse event"');
  });

  it("says who understood the query, the model or the ontology, and marks the person's own objects", () => {
    expect(JSON.stringify(buildSearchView(result))).toContain('Understood from the ontology');
    const byModel = JSON.stringify(buildSearchView({ ...result, understoodBy: { model: 'claude-opus-5-5' }, interpretation: { ...result.interpretation, mine: true } }));
    expect(byModel).toContain('Understood by claude-opus-5-5');
    expect(byModel).toContain('"label":"Yours","color":"blue"');
  });

  it('suggests how to search when nothing matches, and says when only the best are shown', () => {
    const none = JSON.stringify(buildSearchView({ ...result, results: [], total: 0 }));
    expect(none).toContain('Nothing matches for');
    expect(none).toContain('Try fewer words');
    expect(JSON.stringify(buildSearchView({ ...result, total: 80 }))).toContain('80 matches for “serious adverse events PT-09 pneumonia”, the best 1 shown');
    expect(JSON.stringify(buildSearchView({ ...result, interpretation: { ...result.interpretation, types: [] } }))).toContain('"label":"Identifier: PT-09"');
  });
});

describe('an answer (platform spec 5.2, Asking a question; design system spec 4.1, Search)', () => {
  const ae = { iri: 'urn:AE-003', identifier: 'AE-003', type: 'urn:AE', typeLabel: 'Adverse Event', title: 'Jaundice', pluralLabel: 'Adverse Events', state: { Reporting: 'not reported' } };
  const report: MethodOption = { method: 'urn:report', label: 'Report to safety', available: true, blocks: [], archetype: { archetype: 'urn:a', label: 'Fill in' } };
  const asked = (answer: NonNullable<AskResult['answer']>) => ({ question: 'which serious events are not reported?', answer });

  it('leads with the answer in a card, with the identifiers it rests on as links, then those objects with their methods', () => {
    const view = buildAnswerView(asked({ status: 'answered', text: 'One: AE-003.\n\nIt waits for you to report it.', cited: [ae], model: 'claude-opus-5-5', lookedAt: 3 }), {
      methods: new Map([['urn:AE-003', [report]]]),
    });
    expect(validateView(view).errors).toEqual([]);
    const json = JSON.stringify(view);
    expect(json).toContain('"label":"“which serious events are not reported?”"');
    expect(json).toContain('{"component":"CardTitle","props":{"label":"Answer","component":"h2"}}');
    expect(json).toContain('"label":"One: AE-003.","component":"p"');
    expect(json).toContain('"label":"It waits for you to report it.","component":"p"');
    expect(json).toContain('{"component":"Button","props":{"label":"AE-003","variant":"link","isInline":true},"opens":"urn:AE-003"}');
    expect(json).toContain('Answered by claude-opus-5-5, after looking at 3 objects.');
    expect(json).toContain('"label":"Report to safety"');
  });

  it('shows an answer that asks for more, or cannot be given, as an info alert, with no objects', () => {
    const more = buildAnswerView(asked({ status: 'needs more', text: 'Which study do you mean?', cited: [], model: 'm', lookedAt: 0 }));
    expect(validateView(more).errors).toEqual([]);
    expect(JSON.stringify(more)).toContain('"variant":"info","title":"Say a little more"');
    expect(JSON.stringify(buildAnswerView(asked({ status: 'cannot answer', text: 'No.', cited: [], model: 'm', lookedAt: 1 })))).toContain(
      '"title":"This cannot be answered from what you may read"',
    );
    expect(JSON.stringify(more)).not.toContain('Objects in the answer');
  });

  it('says quietly when the question was searched rather than answered', () => {
    const result: SearchResult = {
      query: 'serious adverse events',
      interpretation: { types: [], states: [], identifiers: [], words: ['x'], mine: false },
      results: [{ object: ae, matched: [] }],
      total: 1,
      understoodBy: { ontology: true },
    };
    expect(JSON.stringify(buildSearchView(result, { searched: 'No model is connected to answer questions, so the question was searched.' }))).toContain(
      '"label":"No model is connected to answer questions, so the question was searched.","component":"small"',
    );
  });
});
