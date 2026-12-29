import type { ViewNode, ViewSpec } from '@pablo/pack-patternfly/catalog';
import type { AskResult, HomeView, MethodOption, ListSummary, ObjectSummary, RunView, SearchResult, ToDoItem } from '../data/client';
import { BATCH_ARCHETYPES } from './batchView';
import { group, sections } from './layout';
import { backToHome } from './homeView';
import { MAX_ABOUT } from '@pablo/core/gateway/ask';
import { homeSections, keepingUp } from './homeView';
import { greeting } from './greeting';
import { counted } from './words';
import { listSummary } from './summaryView';
import { chosenValues, filterGroups, isNarrowed, LIST_ASK_FIELD, LIST_ASKED_FIELD, LIST_FILTER_FIELD, narrowed, pluralOf, shownOf, type Narrowing } from './narrowing';
import { BUILT_ARCHETYPES } from './composeView';

/**
 * To do and object lists as view specs (design system spec 4.3), composed from what the gateway returns.
 * Everything on these pages is drawn by the renderer from catalog components.
 */

export const text = (label: string, component?: 'p' | 'small'): ViewNode => ({ component: 'Content', props: component ? { label, component } : { label } });
export const flexOf = (children: ViewNode[]): ViewNode => ({
  component: 'Flex',
  props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' } },
  children,
});
export const stack = (items: ViewNode[][]): ViewNode => ({ component: 'Stack', props: { hasGutter: true }, children: items.map((children) => ({ component: 'StackItem', children })) });
export const gallery = (items: ViewNode[]): ViewNode => ({ component: 'Gallery', props: { hasGutter: true, minWidths: { default: '100%', md: '20rem' } }, children: items });

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function stateLabels(object: ObjectSummary): ViewNode[] {
  return Object.entries(object.state)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dimension, value]) => ({ component: 'Label', props: { label: `${dimension}: ${value}`, color: 'grey', variant: 'outline', isCompact: true } }));
}

/** The speech bubbles that start a conversation about an object in the chat (design system spec 4.1, Ask about this). */
export const askAbout = (object: ObjectSummary): ViewNode => ({
  component: 'Button',
  props: { variant: 'plain', icon: 'comments', 'aria-label': `Ask about ${object.identifier}` },
  asks: object.iri,
});

/**
 * The speech bubbles that start a conversation about the chosen objects, last in the list bar after the set and batch
 * actions (design system spec 4.3, Ask about the chosen). With more than ten chosen it stays focusable and says why not.
 */
export function askAboutChosen(objects: string[]): ViewNode {
  const label = `Ask about the ${objects.length} selected`;
  const tooMany = objects.length > MAX_ABOUT;
  return {
    component: 'Tooltip',
    props: { content: tooMany ? 'Choose ten or fewer to ask about them.' : label },
    children: [{ component: 'Button', props: { variant: 'plain', icon: 'comments', 'aria-label': label, ...(tooMany ? { isAriaDisabled: true } : {}) }, ...(tooMany ? {} : { asks: objects }) }],
  };
}

/** An object's identifier, quiet: small, subtle text, a reference to cite or look up (design system spec 4.3). */
export const quietId = (identifier: string): ViewNode => ({ component: 'Content', props: { label: identifier, component: 'small', isSubtle: true } });

/** A type's name as a small link to that type's list of objects: only in the object panel's header (design system spec 4.3, Type links). */
export const typeLink = (type: string, typeLabel: string): ViewNode => ({ component: 'Button', props: { label: typeLabel, variant: 'link', isInline: true, size: 'sm' }, lists: type });

/**
 * An object's card. Choosing it anywhere but its buttons opens the object in the object panel (design system spec 4.4).
 * Its Ask button is in its body, after its method buttons (design system spec 4.1, Ask about this): see `runnable`.
 * It leads with the title, under the type's name as plain text with the identifier quiet at that line's end.
 */
export function card(object: ObjectSummary, body: ViewNode[][], heading: 'h2' | 'h3' = 'h2', options: { showType?: boolean } = {}): ViewNode {
  return {
    component: 'GalleryItem',
    children: [
      {
        component: 'Card',
        props: { isFullHeight: true },
        opens: object.iri,
        selects: object.iri,
        children: [
          // The object's title as the card's heading, with the type's name above it only in a list of several types.
          {
            component: 'CardHeader',
            children: [
              // In a list of several types the type's name, plain text, and the identifier share one line, the identifier quiet at
              // its end. Nothing on a card but its buttons leads elsewhere: choosing it anywhere opens the object.
              ...(options.showType
                ? [
                    {
                      component: 'Flex',
                      props: { gap: { default: 'gapSm' }, flexWrap: { default: 'nowrap' }, alignItems: { default: 'alignItemsBaseline' }, justifyContent: { default: 'justifyContentSpaceBetween' } },
                      children: [text(object.typeLabel, 'small'), quietId(object.identifier)],
                    } as ViewNode,
                  ]
                : []),
              { component: 'CardTitle', props: { label: object.title, component: heading } },
            ],
          },
          { component: 'CardBody', children: [stack(body)] },
        ],
      },
    ],
  };
}

type Runnable = { method: string; label: string; archetype: { label: string }; onDemand?: boolean; mainAction?: boolean };

/**
 * An object's methods as buttons (design system spec 4.3, Primary methods): what the object is waiting for first and
 * primary, then the other tasks waiting, then the on-demand ones, both secondary. It waits for its open main actions; or,
 * with none open, for two or more other tasks, which are equals. Those whose pattern is not built have no button.
 */
export function methodButtons<T extends Runnable>(methods: T[]): { method: T; variant: 'primary' | 'secondary' }[] {
  const tasks = methods.filter((m) => !m.onDemand);
  const main = tasks.filter((m) => m.mainAction);
  const waiting = new Set(main.length ? main : tasks.length > 1 ? tasks : []);
  const rank = (m: T) => (waiting.has(m) ? 0 : m.onDemand ? 2 : 1);
  return methods
    .filter((m) => BUILT_ARCHETYPES.has(m.archetype.label))
    .sort((a, b) => rank(a) - rank(b))
    .map((method) => ({ method, variant: waiting.has(method) ? 'primary' : 'secondary' }));
}

/**
 * Methods as buttons named for them when their archetype's pattern is built; otherwise as text. Given the object to ask
 * about, its Ask button comes last in the row of buttons, or alone when there are none: the anticipated methods first, then
 * the free-text way forward (design system spec 4.1, Ask about this).
 */
export function runnable(methods: Runnable[], object: string, ask?: ObjectSummary): ViewNode[][] {
  const notYet = methods.filter((t) => !BUILT_ARCHETYPES.has(t.archetype.label));
  const buttons: ViewNode[] = methodButtons(methods).map(({ method: t, variant }) => ({
    component: 'Button',
    props: { label: t.label, variant, size: 'sm' },
    action: { method: t.method, target: object },
  }));
  const rows: ViewNode[][] = [];
  if (buttons.length) rows.push([buttonRow(ask ? [...buttons, askAbout(ask)] : buttons)]);
  if (notYet.length) rows.push([text(`${notYet.map((t) => `${t.label} (${t.archetype.label}, coming soon)`).join(', ')}`, 'small')]);
  if (!buttons.length && ask) rows.push([buttonRow([askAbout(ask)])]);
  return rows;
}

/** A row of buttons, wrapping, with the Ask icon button centered on the small text buttons beside it. */
const buttonRow = (children: ViewNode[]): ViewNode => ({
  component: 'Flex',
  props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsCenter' } },
  children,
});

/** A status label for each run on the object that has not ended (design system spec 4.3). */
export function runLabels(object: ObjectSummary, runs: RunView[]): ViewNode[] {
  return runs
    .filter((r) => r.object === object.iri && (r.status === 'queued' || r.status === 'running'))
    .map((r) => ({ component: 'Label', props: { label: `${r.methodLabel}: ${r.status === 'queued' ? 'waiting to start' : 'running'}`, status: 'info' } }));
}

function header(title: string, summary: string | ViewNode): ViewNode {
  return group([{ component: 'Title', props: { label: title, headingLevel: 'h1' } }, typeof summary === 'string' ? text(summary) : summary], 'gapXs');
}

/** The place on Home the greeting's count of items jumps to. */
const YOUR_WORK = 'your-work';

// ---------------------------------------------------------------- the To do summary (design system spec 4.3)

/** The field the summary's count tiles set: which items the cards show. */
export const TODO_FILTER_FIELD = 'todoFilter';
export type TodoFilter = 'all' | 'urgent' | 'due' | 'overdue';
const DUE_WITHIN_DAYS = 7;

/** Days from today to an ISO date, by calendar date in UTC, as deadlines are stored. */
export const daysUntil = (iso: string, today: Date) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86_400_000);

/** Whether an item is in a filter's set. Overdue items are not also counted as due. */
export function matchesFilter(item: ToDoItem, filter: TodoFilter, today: Date): boolean {
  if (filter === 'urgent') return item.urgency >= 3;
  if (!item.deadline) return filter === 'all';
  const days = daysUntil(item.deadline, today);
  if (filter === 'overdue') return days < 0;
  if (filter === 'due') return days >= 0 && days <= DUE_WITHIN_DAYS;
  return true;
}

function countTile(filter: TodoFilter, title: string, count: number): ViewNode {
  return {
    component: 'GridItem',
    props: { span: 6, md: 3 },
    children: [
      {
        component: 'Card',
        props: { isSelectable: true, value: filter, isFullHeight: true, isCompact: true },
        field: TODO_FILTER_FIELD,
        children: [
          { component: 'CardTitle', props: { label: title, component: 'h3' } },
          { component: 'CardBody', children: [{ component: 'Content', props: { label: String(count), isEditorial: true } }] },
        ],
      },
    ],
  };
}

/** The summary above To do's list: count tiles that narrow it (design system spec 4.3). */
export function buildSummary(items: ToDoItem[], today: Date): ViewNode[] {
  const count = (f: TodoFilter) => items.filter((i) => matchesFilter(i, f, today)).length;
  return [
    {
      component: 'Grid',
      props: { hasGutter: true },
      children: [
        countTile('all', 'Waiting', items.length),
        countTile('urgent', 'Urgent', count('urgent')),
        countTile('due', `Due within ${DUE_WITHIN_DAYS} days`, count('due')),
        countTile('overdue', 'Overdue', count('overdue')),
      ],
    },
  ];
}

// ---------------------------------------------------------------- object lists (design system spec 4.3)

/** The field the list bar's view toggle sets: cards or a list. */
export const LIST_MODE_FIELD = 'listMode';
export type ListMode = 'cards' | 'list';

/** How a list is shown and what is chosen in it, as the view keeps it. */
export interface ListControls {
  mode: ListMode;
  /** Cards show their select control; list rows always have their checkbox. */
  selecting: boolean;
  selected: ReadonlySet<string>;
  /** The set methods the chosen objects qualify for together, from the gateway (platform spec 5.4, Acting on a set). */
  setActions?: { method: string; label: string }[];
  /** New or Add at the bar's end, when the person may create the listed type (platform spec 5.3; design system spec 4.3). */
  create?: { type: string; typeLabel: string; within?: string; verb: 'New' | 'Add' };
  /** What the list can be narrowed by, and is (platform spec 5.2; design system spec 4.3, Narrowing the list). */
  narrowing?: Narrowing;
  /** The statistics that describe the list, when it has any (platform spec 5.2; design system spec 4.3, Summary of a list). */
  summary?: ListSummary;
}
export const NO_CONTROLS: ListControls = { mode: 'cards', selecting: false, selected: new Set() };

/** One object in a list: its status labels, what it offers and what else to say about it. */
export interface ListEntry {
  object: ObjectSummary;
  status: ViewNode[];
  /** Said before its methods on a card, such as "Waiting for you:". */
  intro?: string;
  /** The methods available now. */
  methods: Runnable[];
  /** More about the object, such as why a search matched it. */
  detail?: string;
}

/** The methods every chosen object has available that run for many (platform spec 5.4, Acting on many objects). */
export function commonMethods(entries: ListEntry[], selected: ReadonlySet<string>): Runnable[] {
  const chosen = entries.filter((e) => selected.has(e.object.iri));
  if (!chosen.length) return [];
  return chosen[0].methods.filter(
    (m) => BATCH_ARCHETYPES.has(m.archetype.label) && BUILT_ARCHETYPES.has(m.archetype.label) && chosen.every((e) => e.methods.some((x) => x.method === m.method)),
  );
}

const barItem = (child: ViewNode): ViewNode => ({ component: 'ToolbarItem', children: [child] });

/** New or Add and the type, opening the create form (platform spec 5.3; design system spec 4.3). */
export const createButton = (create: NonNullable<ListControls['create']>): ViewNode => ({
  component: 'Button',
  props: { label: `${create.verb} ${create.typeLabel}`, variant: 'secondary', size: 'sm' },
  creates: create.type,
  ...(create.within ? { within: create.within } : {}),
});
const separator: ViewNode = { component: 'ToolbarItem', props: { variant: 'separator' } };
/** A quiet link in the bar, such as Select. */
const barLink = (label: string, intent: 'select'): ViewNode => ({ component: 'Button', props: { label, variant: 'link', isInline: true }, intent });
/** Batch actions shown as buttons; the rest go in a … menu. */
const SHOWN_BATCH_ACTIONS = 3;

/** Filter, assembled from the listed objects, and Ask about these (design system spec 4.3, Narrowing the list). */
function narrowingControls(listed: ObjectSummary[], n: Narrowing | undefined): ViewNode[] {
  if (!n) return [];
  const plural = pluralOf(listed);
  const groups = filterGroups(listed, n);
  return [
    ...(groups.length
      ? [
          barItem({
            component: 'Select',
            props: { label: 'Filter', 'aria-label': `Filter these ${plural}`, icon: 'filter', count: chosenValues(n).length },
            children: groups.map((g) => ({
              component: 'SelectGroup',
              props: { label: g.label },
              children: g.values.map((v) => ({ component: 'SelectOption', props: { label: v.label, value: v.token, count: v.count }, field: LIST_FILTER_FIELD })),
            })),
          }),
        ]
      : []),
    ...(n.askable ? [barItem({ component: 'TextArea', props: { 'aria-label': `Ask about these ${plural}`, opensFrom: 'ask', isBusy: n.asking, ...(n.asked && !n.asked.found ? { opensWith: n.asked.question } : {}) }, field: LIST_ASK_FIELD, intent: 'ask-list' })] : []),
  ];
}

/** What the list is narrowed by, under the bar: how many are shown, what narrows it, each taken away on its own, and what was said. */
function narrowedBy(shown: number, listed: ObjectSummary[], n: Narrowing | undefined): ViewNode[] {
  if (!n) return [];
  const label = (words: string, value: string, field: string): ViewNode => ({ component: 'Label', props: { label: words, value, isCompact: true }, field });
  const said = n.asked ? [...n.asked.said.map((line) => text(line)), ...(n.asked.by ? [text(n.asked.by, 'small')] : [])] : [];
  const by: ViewNode[] = isNarrowed(n) || n.asked
    ? [
        flexOf([
          ...(isNarrowed(n) ? [text(shownOf(shown, listed), 'small')] : []),
          ...chosenValues(n).map((v) => label(v.label, v.token, LIST_FILTER_FIELD)),
          ...(n.asked ? [label(`“${n.asked.question}”`, 'asked', LIST_ASKED_FIELD)] : []),
          { component: 'Button', props: { label: 'Clear all', variant: 'link', isInline: true, size: 'sm' }, intent: 'clear-narrowing' },
        ]),
      ]
    : [];
  const none = shown ? [] : [text(`None of these ${pluralOf(listed)} has all of that. Take something away to see more.`)];
  return by.length || said.length ? [group([...by, ...said, ...none])] : [];
}

/**
 * The list bar (design system spec 4.3), after Gmail's: the selection control at its start, the chosen objects' actions
 * beside it while any are chosen, and the view toggle at its end.
 */
function listBar(entries: ListEntry[], controls: ListControls, listed: ObjectSummary[]): ViewNode {
  const total = entries.length;
  const chosen = entries.filter((e) => controls.selected.has(e.object.iri)).length;
  const start: ViewNode[] = [];
  if (controls.mode === 'cards' && !controls.selecting) {
    // Cards start select mode from a Select link; once selecting, the bar is the same as List's (design system spec 4.3).
    start.push(barItem(barLink('Select', 'select')));
  } else {
    // Card select mode ends with Stop selecting, first in the bar beside the count, as in Google Drive's selection bar:
    // an icon before the selection control, so it is never read as one of the actions after it (design system spec 4.3).
    if (controls.mode === 'cards') {
      start.push(
        barItem({
          component: 'Tooltip',
          props: { content: 'Stop selecting' },
          children: [{ component: 'Button', props: { variant: 'plain', icon: 'times', 'aria-label': 'Stop selecting' }, intent: 'select' }],
        }),
      );
    }
    start.push(
      barItem({
        component: 'Dropdown',
        props: { 'aria-label': 'Choose which to select', toggle: 'bulk-select', checked: chosen === 0 ? 'none' : chosen === total ? 'all' : 'some', count: chosen },
        children: [
          { component: 'DropdownItem', props: { label: `Select all (${total})` }, intent: 'select-all' },
          { component: 'DropdownItem', props: { label: 'Select none' }, intent: 'clear-selection' },
        ],
      }),
    );
  }
  if (chosen) {
    // Set actions first: methods on the chosen objects as one set (platform spec 5.4, Acting on a set). Then batch
    // actions: the per-object methods every chosen object has, run once for each.
    const sets = chosen > 1 ? (controls.setActions ?? []) : [];
    const batch = [...sets, ...commonMethods(entries, controls.selected)];
    start.push(separator);
    for (const m of batch.slice(0, SHOWN_BATCH_ACTIONS)) start.push(barItem({ component: 'Button', props: { label: m.label, variant: 'plain' }, batch: m.method }));
    const more = batch.slice(SHOWN_BATCH_ACTIONS);
    if (more.length) {
      start.push(
        barItem({
          component: 'Dropdown',
          props: { 'aria-label': 'More actions for the selected' },
          children: more.map((m) => ({ component: 'DropdownItem', props: { label: m.label }, batch: m.method })),
        }),
      );
    }
  }
  if (chosen) start.push(barItem(askAboutChosen(entries.filter((e) => controls.selected.has(e.object.iri)).map((e) => e.object.iri))));
  const groups: ViewNode[] = [
    { component: 'ToolbarGroup', props: { variant: 'action-group-plain' }, children: start },
    {
      component: 'ToolbarGroup',
      props: { align: { default: 'alignEnd' } },
      children: [
        // While objects are chosen the bar is for acting on them; creating another waits until the choice is cleared (spec 4.3).
        ...(controls.create && !chosen ? [barItem(createButton(controls.create))] : []),
        // Filter and Ask about these, directly before the toggle; they too step aside while objects are chosen.
        ...(chosen ? [] : narrowingControls(listed, controls.narrowing)),
        barItem({
          component: 'ToggleGroup',
          props: { 'aria-label': 'Show objects as', isCompact: true },
          children: [
            { component: 'ToggleGroupItem', props: { value: 'cards', icon: 'th-large', 'aria-label': 'Cards' }, field: LIST_MODE_FIELD },
            { component: 'ToggleGroupItem', props: { value: 'list', icon: 'list', 'aria-label': 'List' }, field: LIST_MODE_FIELD },
          ],
        }),
      ],
    },
  ];
  // Sticky, so what is chosen and the batch actions stay in view while the person scrolls to choose more.
  return { component: 'Toolbar', props: { isSticky: true }, children: [{ component: 'ToolbarContent', children: groups }] };
}

function entryCard(entry: ListEntry, heading: 'h2' | 'h3', showType: boolean): ViewNode {
  const body: ViewNode[][] = [];
  if (entry.status.length) body.push([flexOf(entry.status)]);
  // The state. In a list of one type the identifier is quiet at this row's end; in a list of several it is on the type's line
  // above the title. Either way it takes no line of its own (design system spec 4.3).
  body.push(
    showType
      ? [flexOf(stateLabels(entry.object))]
      : [
          {
            component: 'Flex',
            props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsCenter' }, justifyContent: { default: 'justifyContentSpaceBetween' } },
            children: [flexOf(stateLabels(entry.object)), quietId(entry.object.identifier)],
          },
        ],
  );
  if (entry.detail) body.push([text(entry.detail, 'small')]);
  if (entry.methods.length) body.push([text(entry.intro ?? 'You can:', 'small')]);
  body.push(...runnable(entry.methods, entry.object.iri, entry.object));
  return card(entry.object, body, heading, { showType });
}

/** The state dimensions of the listed objects, as table columns: each object's lifecycle first, then the rest by name. */
function stateColumns(entries: ListEntry[]): string[] {
  const columns: string[] = [];
  for (const { object } of entries) {
    const lifecycle = object.lifecycle?.dimension;
    const names = Object.keys(object.state).sort((a, b) => (a === lifecycle ? -1 : b === lifecycle ? 1 : a.localeCompare(b)));
    for (const name of names) if (!columns.includes(name)) columns.push(name);
  }
  return columns;
}

// Every cell keeps its content on one line, so a wide table scrolls sideways rather than wrapping (design system spec 4.3).
const th = (label: string): ViewNode => ({ component: 'Th', props: { label, modifier: 'nowrap' } });
const td = (column: string, children: ViewNode[] = []): ViewNode => ({ component: 'Td', props: { dataLabel: column, modifier: 'nowrap' }, children });

/** A row's actions: what the object is waiting for raised, or else one method, the rest in a … menu (design system spec 4.3), then Ask about this last (4.1). */
function rowActions(entry: ListEntry): ViewNode[] {
  const o = entry.object;
  const buttons = methodButtons(entry.methods);
  const raised = Math.max(1, buttons.filter((b) => b.variant === 'primary').length);
  const rest = buttons.slice(raised);
  const methods: ViewNode[] = buttons.slice(0, raised).map(({ method: m, variant }) => ({ component: 'Button', props: { label: m.label, variant, size: 'sm' }, action: { method: m.method, target: o.iri } }));
  if (rest.length) {
    methods.push({
      component: 'Dropdown',
      props: { 'aria-label': `More actions for ${o.identifier}` },
      children: rest.map(({ method: m }) => ({ component: 'DropdownItem', props: { label: m.label }, action: { method: m.method, target: o.iri } })),
    });
  }
  // The anticipated methods first, then the free-text way forward at the right end of the column, lined up down the list.
  const row = (children: ViewNode[], justify: string): ViewNode => ({
    component: 'Flex',
    props: { gap: { default: 'gapSm' }, flexWrap: { default: 'nowrap' }, alignItems: { default: 'alignItemsCenter' }, justifyContent: { default: justify } },
    children,
  });
  if (!methods.length) return [row([askAbout(o)], 'justifyContentFlexEnd')];
  // What is raised and its … menu stay side by side, with Ask apart from them at the end.
  return [row([row(methods, 'justifyContentFlexStart'), askAbout(o)], 'justifyContentSpaceBetween')];
}

/**
 * The list view (design system spec 4.3): a table with a column for each fact, the state dimensions headed by name and
 * their values in plain text, and the actions last.
 */
function objectTable(entries: ListEntry[], name: string): ViewNode {
  const columns = stateColumns(entries);
  const mixed = new Set(entries.map((e) => e.object.type)).size > 1;
  const hasDetail = entries.some((e) => e.detail);
  // Attention only when some object needs it: a deadline, urgency or a run in progress.
  const hasAttention = entries.some((e) => e.status.length);
  const head: ViewNode[] = [
    th('Title'),
    ...(mixed ? [th('Type')] : []),
    ...(hasAttention ? [th('Attention')] : []),
    ...columns.map(th),
    ...(hasDetail ? [th('Matched')] : []),
    // The actions stay in view at the end of the row while a wide table scrolls under them.
    { component: 'Th', props: { screenReaderText: 'Actions', modifier: 'fitContent', isStickyColumn: true, stickyRightOffset: '0', hasLeftBorder: true } },
  ];
  const rows = entries.map((entry): ViewNode => {
    const o = entry.object;
    return {
      component: 'Tr',
      selects: o.iri,
      children: [
        // The title, then the identifier after it, quiet: there is no column for it (design system spec 4.3).
        td('Title', [
          {
            component: 'Flex',
            props: { gap: { default: 'gapSm' }, flexWrap: { default: 'nowrap' }, alignItems: { default: 'alignItemsBaseline' } },
            children: [{ component: 'Button', props: { label: o.title, variant: 'link', isInline: true }, opens: o.iri }, quietId(o.identifier)],
          },
        ]),
        ...(mixed ? [td('Type', [text(o.typeLabel)])] : []),
        ...(hasAttention ? [td('Attention', entry.status.length ? [flexOf(entry.status)] : [])] : []),
        ...columns.map((c) => td(c, o.state[c] ? [text(o.state[c])] : [])),
        ...(hasDetail ? [td('Matched', entry.detail ? [text(entry.detail.replace(/^Matched: /, ''), 'small')] : [])] : []),
        { component: 'Td', props: { isActionCell: true, modifier: 'fitContent', isStickyColumn: true, stickyRightOffset: '0', hasLeftBorder: true }, children: rowActions(entry) },
      ],
    };
  });
  return {
    component: 'Table',
    props: { 'aria-label': name },
    children: [
      { component: 'Thead', children: [{ component: 'Tr', children: head }] },
      { component: 'Tbody', children: rows },
    ],
  };
}

/** An object list (design system spec 4.3): the list bar, then the objects as cards or as a list. */
export function objectList(entries: ListEntry[], controls: ListControls, name: string, heading: 'h2' | 'h3' = 'h2'): ViewNode[] {
  // An empty list still offers New, so the first object of a type can be made (platform spec 5.3).
  if (!entries.length) return controls.create ? [{ component: 'Flex', props: { gap: { default: 'gapSm' } }, children: [createButton(controls.create)] }] : [];
  const listed = entries.map((e) => e.object);
  const { narrowing } = controls;
  const staying = new Set(narrowed(listed, narrowing).map((o) => o.iri));
  // An object the list was asked for says why it was found (design system spec 4.3, Narrowing the list).
  const shown = entries.filter((e) => staying.has(e.object.iri)).map((e) => (narrowing?.asked?.matched[e.object.iri] ? { ...e, detail: narrowing.asked.matched[e.object.iri] } : e));
  // The type's name is shown, as a link, only when the list holds more than one type.
  const objects: ViewNode =
    // Every card names its type above its title, as an indicator of what kind of object it is (design system spec 4.3).
    controls.mode === 'list' ? objectTable(shown, name) : gallery(shown.map((e) => entryCard(e, heading, true)));
  // The bar and the objects share one parent, so the sticky bar stays in view all the way down the list. The summary stands
  // above them, and scrolls away with the page.
  return [...(controls.summary ? [listSummary(controls.summary, listed, narrowing?.chosen ?? new Set(), heading)] : []), group([listBar(shown, controls, listed), ...narrowedBy(shown.length, listed, narrowing), ...(shown.length ? [objects] : [])], 'gapMd')];
}

/** To do's items as list entries: deadline, urgency and runs as status, and the tasks waiting, else the actions. */
export function todoEntries(items: ToDoItem[], runs: RunView[], today: Date): ListEntry[] {
  return items.map((item) => {
    const status: ViewNode[] = [];
    // A deadline already past says so, as a danger, not a warning.
    if (item.deadline) {
      const overdue = daysUntil(item.deadline, today) < 0;
      status.push({ component: 'Label', props: { label: `${overdue ? 'Overdue since' : 'Due'} ${formatDate(item.deadline)}`, status: overdue ? 'danger' : 'warning' } });
    }
    if (item.urgency >= 3) status.push({ component: 'Label', props: { label: 'Urgent', status: 'danger' } });
    status.push(...runLabels(item.object, runs));
    const waiting = item.tasks.length ? item.tasks : item.actions;
    return { object: item.object, status, intro: item.tasks.length ? 'Waiting for you:' : 'You can:', methods: waiting };
  });
}

export function buildTodoView(
  allItems: ToDoItem[],
  who: { name: string; roles: string },
  notice?: ViewNode,
  runs: RunView[] = [],
  options: { filter?: TodoFilter; today?: Date; controls?: ListControls; home?: HomeView } = {},
): ViewSpec {
  const today = options.today ?? new Date();
  const filter = options.filter ?? 'all';
  const items = allItems.filter((i) => matchesFilter(i, filter, today));
  const entries = todoEntries(items, runs, today);
  // The count is a link to Your work, further down the page (design system spec 4.3, The greeting).
  const summary: ViewNode = allItems.length
    ? {
        component: 'Content',
        props: { label: `${allItems.length === 1 ? 'needs' : 'need'} you as ${who.roles}. Nearest deadline first, then the most urgent.` },
        children: [{ component: 'Button', props: { label: `${allItems.length} ${allItems.length === 1 ? 'item' : 'items'}`, variant: 'link', isInline: true }, jumpsTo: YOUR_WORK }],
      }
    : text(`Nothing needs you as ${who.roles} right now.`);
  const narrowed = filter !== 'all' && allItems.length > 0;
  return {
    pattern: 'card-view',
    because: `Home for ${who.name}, ${who.roles}: the metrics their roles watch, where things stand, and objects with a task they can run now or urgent objects they can act on`,
    root: sections([
      ...(notice ? [notice] : []),
      // The greeting is the page's main heading (design system spec 4.3, The greeting).
      header(greeting(who.name, today), summary),
      // Home: the person's world and where things stand, then their work (platform spec 5.1, Home).
      ...(options.home ? homeSections(options.home) : []),
      ...(allItems.length || options.home
        ? [
            group([
              { component: 'Title', props: { label: 'Your work', headingLevel: 'h2', size: 'lg' }, anchor: YOUR_WORK } as ViewNode,
              ...(allItems.length ? buildSummary(allItems, today) : []),
              ...(options.home ? [text(keepingUp(options.home, allItems.filter((i) => matchesFilter(i, 'overdue', today)).length))] : []),
            ]),
          ]
        : []),
      ...(narrowed && !items.length ? [text('Nothing matches. Choose Waiting to see every item.')] : []),
      ...objectList(entries, options.controls ?? NO_CONTROLS, 'To do'),
    ]),
  };
}

/**
 * A type's objects (design system spec 4.3). Each card offers the methods the person can run on it now, which is how
 * on-demand methods are reached, and shows runs in progress.
 */
/** Objects as list entries: runs as status, and the methods available now. */
export function objectEntries(objects: ObjectSummary[], options: { methods?: Map<string, MethodOption[]>; runs?: RunView[] } = {}): ListEntry[] {
  return objects.map((o) => ({
    object: o,
    status: runLabels(o, options.runs ?? []),
    methods: (options.methods?.get(o.iri) ?? []).filter((m) => m.available),
  }));
}

export function buildTypeView(
  pluralLabel: string,
  objects: ObjectSummary[],
  options: { label?: string; methods?: Map<string, MethodOption[]>; runs?: RunView[]; notice?: ViewNode; controls?: ListControls } = {},
): ViewSpec {
  const entries = objectEntries(objects, options);
  return {
    pattern: 'card-view',
    because: `The ${pluralLabel.toLowerCase()} the person may read, with the methods they can run on each now`,
    root: sections([
      ...(options.notice ? [options.notice] : []),
      // The way back to Home stands a little above the heading, as on a metric's page (design system spec 4.3, Home).
      group([backToHome, header(pluralLabel, counted(objects.length, options.label ?? objects[0]?.typeLabel ?? pluralLabel, pluralLabel))], 'gapMd'),
      ...objectList(entries, options.controls ?? NO_CONTROLS, pluralLabel),
    ]),
  };
}

/** What a search understood, as labels: the types, states, links and words it used (platform spec 5.2). */
function understood(result: SearchResult): ViewNode[] {
  const i = result.interpretation;
  const label = (text: string): ViewNode => ({ component: 'Label', props: { label: text, color: 'blue', isCompact: true } });
  return [
    ...i.types.map((t) => label(`Type: ${t.label}`)),
    ...i.states.map((s) => label(`${s.dimensionLabel}: ${s.label}`)),
    ...i.identifiers.map((o) => label(i.types.length ? `Linked to ${o.identifier}` : `Identifier: ${o.identifier}`)),
    ...(i.words.length ? [label(`Words: ${i.words.join(' ')}`)] : []),
    ...(i.mine ? [label('Yours')] : []),
  ];
}

/**
 * The search page (design system spec 4.1, Search): how the query was understood, then the results as cards like an
 * object list, each saying why it matched and offering the methods the person can run now.
 */
export function buildSearchView(
  result: SearchResult,
  options: { methods?: Map<string, MethodOption[]>; runs?: RunView[]; notice?: ViewNode; controls?: ListControls; searched?: string } = {},
): ViewSpec {
  const entries: ListEntry[] = result.results.map(({ object: o, matched }) => ({
    object: o,
    status: runLabels(o, options.runs ?? []),
    methods: (options.methods?.get(o.iri) ?? []).filter((m) => m.available),
    ...(matched.length ? { detail: `Matched: ${matched.join(' · ')}` } : {}),
  }));
  const chips = understood(result);
  const count = result.total === 0 ? 'Nothing matches' : `${result.total} ${result.total === 1 ? 'match' : 'matches'}`;
  const shown = result.total > result.results.length ? `, the best ${result.results.length} shown` : '';
  return {
    pattern: 'card-view',
    because: `Search for "${result.query}": the objects the person may read that it finds, best first`,
    root: sections([
      ...(options.notice ? [options.notice] : []),
      // The title and how many matched, then how the query was understood as one group beneath it.
      group([
        header('Search', `${count} for “${result.query}”${shown}`),
        // A question searched rather than answered says so, quietly (design system spec 4.1, Search).
        group([...(options.searched ? [text(options.searched, 'small')] : []), text('model' in result.understoodBy ? `Understood by ${result.understoodBy.model}` : 'Understood from the ontology', 'small'),
          // Why no model did, unless the line above already says why one failed.
          ...(!options.searched && 'reason' in result.understoodBy && result.understoodBy.reason ? [text(result.understoodBy.reason, 'small')] : []), ...(chips.length ? [flexOf(chips)] : [])]),
      ], 'gapMd'),
      ...(result.total === 0 ? [text('Try fewer words, a type such as “queries”, a state such as “open”, or an identifier such as SC-003.')] : []),
      ...objectList(entries, options.controls ?? NO_CONTROLS, 'Search results'),
    ]),
  };
}

/** What heads an answer that asks for more, or that cannot be given (design system spec 4.1, Search). */
const UNANSWERED: Record<'needs more' | 'cannot answer', string> = {
  'needs more': 'Say a little more',
  'cannot answer': 'This cannot be answered from what you may read',
};

/**
 * The search page with a model's answer (platform spec 5.2, Asking a question; design system spec 4.1, Search): the answer
 * in a card, with the identifiers it rests on as links, then those objects as an object list.
 */
export function buildAnswerView(
  result: AskResult & { answer: NonNullable<AskResult['answer']> },
  options: { methods?: Map<string, MethodOption[]>; runs?: RunView[]; notice?: ViewNode; controls?: ListControls } = {},
): ViewSpec {
  const { answer } = result;
  const paragraphs = answer.text.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean).map((p) => text(p, 'p'));
  const by = text(`Answered by ${answer.model}, after looking at ${answer.lookedAt} ${answer.lookedAt === 1 ? 'object' : 'objects'}.`, 'small');
  const links = answer.cited.map((o): ViewNode => ({ component: 'Button', props: { label: o.identifier, variant: 'link', isInline: true }, opens: o.iri }));
  const body: ViewNode =
    answer.status === 'answered'
      ? {
          component: 'Card',
          children: [
            { component: 'CardHeader', children: [{ component: 'CardTitle', props: { label: 'Answer', component: 'h2' } }] },
            {
              component: 'CardBody',
              children: [stack([paragraphs, ...(links.length ? [[text('Based on', 'small'), flexOf(links)]] : []), [by]])],
            },
          ],
        }
      : { component: 'Alert', props: { variant: 'info', title: UNANSWERED[answer.status], isInline: true, component: 'h2' }, children: [...paragraphs, by] };
  const entries: ListEntry[] = answer.cited.map((o) => ({
    object: o,
    status: runLabels(o, options.runs ?? []),
    methods: (options.methods?.get(o.iri) ?? []).filter((m) => m.available),
  }));
  return {
    pattern: 'card-view',
    because: `The answer to "${result.question}", from what the person may read, and the objects it rests on`,
    root: sections([
      ...(options.notice ? [options.notice] : []),
      header('Search', `“${result.question}”`),
      body,
      ...objectList(entries, options.controls ?? NO_CONTROLS, 'Objects in the answer'),
    ]),
  };
}

/** While a question is worked on: it may take a model several steps (design system spec 4.1, Search). */
export const answeringView = (question: string): ViewSpec => ({
  pattern: 'card-view',
  because: 'Waiting for the answer',
  root: {
    component: 'Bullseye',
    children: [stack([[{ component: 'Spinner', props: { size: 'lg', 'aria-valuetext': `Working on “${question}”` } }], [text(`Working on “${question}”…`, 'small')]])],
  },
});

export const loadingView: ViewSpec = {
  pattern: 'card-view',
  because: 'Waiting for the gateway',
  root: { component: 'Bullseye', children: [{ component: 'Spinner', props: { size: 'lg', 'aria-valuetext': 'Loading' } }] },
};
