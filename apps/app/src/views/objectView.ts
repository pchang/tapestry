import type { ViewNode, ViewSpec } from '@pablo/pack-patternfly/catalog';
import { isWebAddress } from '@pablo/pack-patternfly/validateView';
import type { AgentActivity, Journey, JourneyStatus, MethodOption, ObjectView, RelationshipEnd, RunView, BriefingView, ObjectSummary } from '../data/client';
import { briefingTiers } from './briefingView';
import { group, sections } from './layout';
import { createButton, daysUntil, flexOf, formatDate, NO_CONTROLS, objectEntries, objectList, quietId, runLabels, runnable, stack, stateLabels, text, typeLink, type ListControls } from './orientView';
import { inText } from './words';

/**
 * One object in the object panel (platform spec 5.1, Within an object; design system spec 4.4), composed from what the
 * gateway reads. Its sections come from the object's relationship ends in the ontology, never from its type.
 */

/** The field the panel's tabs set: which section is shown. */
export const OBJECT_TAB_FIELD = 'objectTab';
export const OVERVIEW_TAB = 'overview';
export const ACTIVITY_TAB = 'activity';

/** A term's local name, such as runsAt for …#runsAt, made safe for an element id. */
const localName = (iri: string) => (iri.split(/[#/]/).pop() ?? iri).replace(/[^A-Za-z0-9_-]/g, '-');

/**
 * A relationship end's tab key: its direction, relationship and the type at its other end, so each is distinct. PatternFly
 * makes element ids from it, so it holds only characters an id may.
 */
export const endKey = (end: Pick<RelationshipEnd, 'direction' | 'relationship' | 'type'>) => [end.direction, localName(end.relationship), localName(end.type)].join('-');


/** The ends that hold at most one object go in the overview; the others each get a tab. */
const isTab = (end: RelationshipEnd) => !end.one;

const sentenceCase = (phrase: string) => phrase[0].toUpperCase() + phrase.slice(1);

/**
 * Names for a set of ends: the type at the other end, or how the relationship reads when two ends reach the same type or
 * an end reaches the object's own type (platform spec 5.1, Names).
 */
function names(ends: RelationshipEnd[], own: string, name: (end: RelationshipEnd) => string): Map<RelationshipEnd, string> {
  return new Map(
    ends.map((end) => {
      if (end.type === own) return [end, sentenceCase(end.label)];
      return [end, ends.filter((e) => e.type === end.type).length > 1 ? `${name(end)} (${end.label})` : name(end)];
    }),
  );
}

const dl = (rows: [string, ViewNode[]][]): ViewNode => ({
  component: 'DescriptionList',
  props: { isCompact: true, isHorizontal: true, termWidth: '16ch' },
  children: rows.map(([term, description]) => ({
    component: 'DescriptionListGroup',
    children: [
      { component: 'DescriptionListTerm', props: { label: term } },
      { component: 'DescriptionListDescription', children: description },
    ],
  })),
});

const heading = (label: string): ViewNode => ({ component: 'Title', props: { label, headingLevel: 'h3', size: 'md' } });
/** A section of the overview: its heading, then what it holds, close together (design system spec 4.5). */
const part = (title: string, body: ViewNode): ViewNode => group([heading(title), body]);

/**
 * A signing request's signers in order (design system spec 4.4; platform spec 3.3, The notary practice): who signed, when
 * and what it means, then the roles still to sign; how long it has waited; what it is on and what was given.
 */
function signatures(s: NonNullable<ObjectView['signing']>): ViewNode {
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  return dl([
    ['On', [opens(s.on.iri, `${s.on.identifier} · ${s.on.title}`)]],
    ...s.inputs.map(({ label, value }): [string, ViewNode[]] => [label, [text(value)]]),
    ...s.signers.map((x, i): [string, ViewNode[]] => [
      `Signature ${i + 1}`,
      [{ component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapNone' } }, children: [text(x.signerName ? `${x.signerName}, ${when(x.signedAt!)}` : `Waiting for the ${x.roleLabel}`), quietId(x.meaning)] }],
    ]),
    ...(s.waitingDays === undefined ? [] : [['Waiting', [text(`${days(s.waitingDays)}${s.atMostDays === undefined ? '' : `, of at most ${s.atMostDays}`}`)]] as [string, ViewNode[]]]),
    ['Signing practice', [text(`${s.practice.label}, version ${s.practice.number}`)]],
  ]);
}

/** What the panel knows of an object's briefing: it is read beside the object, which never waits for it (design system spec 4.4). */
export interface BriefingState {
  /** Null when the object's type has none. */
  view?: BriefingView | null;
  /** True once it has taken long enough to say so. */
  slow?: boolean;
  refused?: string[];
}
/** A figure opened in the overview's place: what it counts and exactly its objects, once read. */
export interface FigureState {
  label?: string;
  comment?: string;
  objects?: ObjectSummary[];
  methods?: Map<string, MethodOption[]>;
  refused?: string[];
}

/** The briefing's tiers, or its place while it is read, or why it cannot be. */
function briefed({ view, slow, refused }: BriefingState, object?: string): ViewNode[] {
  if (refused) return [{ component: 'Alert', props: { variant: 'warning', title: 'The briefing cannot be shown', isInline: true, component: 'h3' }, children: refused.map((r) => text(r)) }];
  if (view) return briefingTiers(view, OBJECT_TAB_FIELD, object);
  return view === undefined && slow ? [{ component: 'Bullseye', children: [{ component: 'Spinner', props: { size: 'lg', 'aria-valuetext': 'Reading the briefing' } }] }] : [];
}

/** A figure's objects as an object list like any other, with the way back to the overview above it. */
function figureObjects(figure: FigureState, options: { runs?: RunView[]; controls?: ListControls }): ViewNode {
  const back: ViewNode = { component: 'Button', props: { label: 'Back to overview', variant: 'link', icon: 'arrow-left', isInline: true }, fills: { field: OBJECT_TAB_FIELD, value: OVERVIEW_TAB } };
  const body: ViewNode[] = figure.refused
    ? [{ component: 'Alert', props: { variant: 'warning', title: 'These objects cannot be shown', isInline: true, component: 'h3' }, children: figure.refused.map((r) => text(r)) }]
    : figure.objects
      ? [group([heading(figure.label!), text(figure.comment!)], 'gapXs'), ...objectList(objectEntries(figure.objects, { methods: figure.methods, runs: options.runs }), options.controls ?? NO_CONTROLS, figure.label!, 'h3')]
      : [{ component: 'Bullseye', children: [{ component: 'Spinner', props: { size: 'lg', 'aria-valuetext': 'Loading' } }] }];
  return group([flexOf([back]), ...body], 'gapMd');
}

function overview(view: ObjectView, today: Date, briefing?: BriefingState): ViewNode {
  const parts: ViewNode[] = briefing ? briefed(briefing, view.iri) : [];
  const properties = Object.entries(view.properties).sort(([a], [b]) => a.localeCompare(b));
  // A value an outside agent wrote says so, quietly, so a person weighs it as an outside claim (design system spec 4.4).
  // A web address is a link to it, opening in a new tab; one that is not http or https stays text (design system spec 4.4).
  const shown = (k: string, v: string): ViewNode => {
    const addresses = view.webAddresses?.[k];
    if (!addresses?.length) return text(v);
    const parts = addresses.map((a): ViewNode => (isWebAddress(a) ? { component: 'Button', props: { label: a, variant: 'link', isInline: true, icon: 'external-link-alt', iconPosition: 'end' }, visits: a } : text(a)));
    return parts.length === 1 ? parts[0] : flexOf(parts);
  };
  const value = (k: string, v: string): ViewNode[] =>
    view.byOutsideAgents?.[k] ? [{ component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapNone' } }, children: [shown(k, v), quietId(`Written by ${view.byOutsideAgents[k]}`)] }] : [shown(k, v)];
  if (view.signing) parts.push(part('Signatures', signatures(view.signing)));
  parts.push(part('Details', properties.length ? dl(properties.map(([k, v]) => [sentenceCase(k), value(k, v)])) : text('No details recorded.')));

  const linked = view.links.filter((end) => !isTab(end));
  if (linked.length) {
    const named = names(linked, view.type, (end) => end.typeLabel);
    parts.push(
      part(
        'Linked',
        dl(
        linked.map((end) => [
          named.get(end)!,
            end.objects.length
              ? [flexOf(end.objects.map((o) => ({ component: 'Button', props: { label: `${o.identifier} · ${o.title}`, variant: 'link', isInline: true }, opens: o.iri })))]
              : [text('None')],
          ]),
        ),
      ),
    );
  }

  const about: [string, ViewNode[]][] = [
    ['Type', [text(view.typeLabel)]],
    ['Domain', [text(view.domainLabel)]],
  ];
  if (view.lifecycle) about.push([view.lifecycle.dimension, [text(`${view.lifecycle.stage}, stage ${view.lifecycle.position + 1} of ${view.lifecycle.stages.length}`)]]);
  if (view.deadline) about.push(['Deadline', [text(`${formatDate(view.deadline)}${daysUntil(view.deadline, today) < 0 ? ', overdue' : ''}`)]]);
  about.push([
    'Last change',
    [text(view.lastChange ? `${view.lastChange.methodLabel} by ${view.lastChange.personName}, ${new Date(view.lastChange.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : 'None since it was recorded')],
  ]);
  parts.push(part('About', dl(about)));
  return sections(parts);
}

const when = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const cell = (column: string, children: ViewNode[]): ViewNode => ({ component: 'Td', props: { dataLabel: column }, children });
const opens = (object: string, identifier: string): ViewNode => ({ component: 'Button', props: { label: identifier, variant: 'link', isInline: true }, opens: object });

function activityTable(name: string, columns: string[], rows: ViewNode[][]): ViewNode {
  return {
    component: 'Table',
    props: { 'aria-label': name, variant: 'compact' },
    children: [
      { component: 'Thead', children: [{ component: 'Tr', children: columns.map((label) => ({ component: 'Th', props: { label } })) }] },
      { component: 'Tbody', children: rows.map((cells) => ({ component: 'Tr', children: cells.map((c, i) => cell(columns[i], [c])) })) },
    ],
  };
}

/**
 * An outside agent's activity (design system spec 4.4, Activity; platform spec 3.4, Outside agents, Audit): what it
 * committed and proposed, with its reasons, then what it read, newest first.
 */
function activity(a: AgentActivity): ViewNode {
  const showing = (shown: number, total: number) => (shown < total ? `, the latest ${shown}` : '');
  const done = a.commits.length
    ? activityTable('Commits and proposals', ['What', 'On', 'When', 'Reason'], a.commits.map((c) => [text(c.what), opens(c.object, c.objectIdentifier), text(when(c.at)), text(c.reason ?? '')]))
    : text('Nothing committed or proposed yet.');
  const read = a.reads.length
    ? activityTable('Reads', ['Object', 'When'], a.reads.map((r) => [opens(r.object, r.objectIdentifier), text(when(r.at))]))
    : text('Nothing read yet.');
  return sections([
    part(`Commits and proposals: ${a.commitCount}${showing(a.commits.length, a.commitCount)}`, done),
    part(`Reads: ${a.readCount}${showing(a.reads.length, a.readCount)}`, read),
  ]);
}

/** A tab's objects as an object list like any other (design system spec 4.4 and 4.3): the list bar, then cards or a list. */
function section(
  view: ObjectView,
  end: RelationshipEnd,
  name: string,
  options: { methods?: Map<string, MethodOption[]>; runs?: RunView[]; controls?: ListControls },
): ViewNode {
  const sentence = `This ${inText(view.typeLabel)} ${end.label} ${end.objects.length === 1 ? `this ${inText(end.typeLabel)}` : `these ${inText(end.pluralLabel)}`}.`;
  // Add creates a new object inside this one, when the person may (platform spec 5.3; design system spec 4.3).
  const create = end.canAdd ? { type: end.type, typeLabel: end.typeLabel, within: view.iri, verb: 'Add' as const } : undefined;
  if (!end.objects.length) return group([text(`No ${inText(end.pluralLabel)} yet.`), ...(create ? [createButton(create)] : [])], 'gapMd');
  return group([text(sentence), ...objectList(objectEntries(end.objects, options), { ...(options.controls ?? NO_CONTROLS), create }, name, 'h3')], 'gapMd');
}

/** How each stage of a journey is drawn, and said: never by its icon or color alone (design system spec 4.4, Journey). */
const STEP: Record<JourneyStatus, { variant: 'success' | 'info' | 'pending'; said: string; description?: string }> = {
  passed: { variant: 'success', said: 'passed' },
  current: { variant: 'info', said: 'now', description: 'Now' },
  upcoming: { variant: 'pending', said: 'to come' },
  skipped: { variant: 'pending', said: 'skipped', description: 'Skipped' },
  unknown: { variant: 'pending', said: 'not known', description: 'Not known' },
};

/** The object's journey along its lifecycle, as a progress stepper: vertical on phones, horizontal from md up. */
export function journeyStepper(journey: Journey): ViewNode {
  const now = journey.steps.findIndex((s) => s.status === 'current');
  const current = journey.steps[now];
  const where = current.exit ? `now ${current.stage}, an exit` : `now ${current.stage}, stage ${now + 1} of ${journey.steps.length}`;
  return {
    component: 'ProgressStepper',
    props: { 'aria-label': `Journey: ${journey.dimension}, ${where}`, horizontalFrom: 'md' },
    because: `Where the object is along its ${journey.dimension.toLowerCase()}, from its lifecycle in the ontology and its own commits`,
    children: journey.steps.map((step) => {
      const look = STEP[step.status];
      return {
        component: 'ProgressStep',
        props: {
          label: step.stage,
          variant: step.exit ? 'danger' : look.variant,
          ...(step.status === 'current' ? { isCurrent: true } : {}),
          ...(look.description ? { description: look.description } : {}),
          'aria-label': `${step.stage}, ${look.said}${step.exit ? ', an exit' : ''}`,
        },
      };
    }),
  };
}

/**
 * The object panel's content: the header (identity, state, deadline and urgency, runs, and the methods the person can run
 * now), then tabs for the overview and each relationship end that holds many objects, contained objects first.
 */
export function buildObjectView(
  view: ObjectView,
  options: {
    methods?: MethodOption[];
    related?: Map<string, MethodOption[]>;
    runs?: RunView[];
    notice?: ViewNode;
    today?: Date;
    controls?: ListControls;
    editable?: boolean;
    briefing?: BriefingState;
    figure?: FigureState;
    /** Whether its preview world is being built, or why it could not be (platform spec 3.4, Many worlds). */
    preview?: { building: boolean; refused?: string[] };
  } = {},
): ViewSpec {
  const today = options.today ?? new Date();
  const status: ViewNode[] = [];
  if (view.deadline) {
    const overdue = daysUntil(view.deadline, today) < 0;
    status.push({ component: 'Label', props: { label: `${overdue ? 'Overdue since' : 'Due'} ${formatDate(view.deadline)}`, status: overdue ? 'danger' : 'warning' } });
  }
  if (view.urgency >= 3) status.push({ component: 'Label', props: { label: 'Urgent', status: 'danger' } });
  status.push(...runLabels(view, options.runs ?? []));

  const header: ViewNode[][] = [
    [
      // The type's name, a link to its list, then the identifier, quiet (design system spec 4.4).
      { component: 'Flex', props: { gap: { default: 'gapXs' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsBaseline' } }, children: [typeLink(view.type, view.typeLabel), quietId(`· ${view.identifier}`)] },
      { component: 'Title', props: { label: view.title, headingLevel: 'h2', size: '2xl' } },
    ],
  ];
  if (status.length) header.push([flexOf(status)]);
  if (Object.keys(view.state).length) header.push([flexOf(stateLabels(view))]);
  const available = (options.methods ?? []).filter((m) => m.available);
  // The methods the person can run now, then Edit when they may edit it, then Ask about this last, as on a card
  // (platform spec 5.3; design system spec 4.1 and 4.4).
  const actions = runnable(available, view.iri, view);
  const edit: ViewNode = { component: 'Button', props: { label: 'Edit', variant: 'secondary', size: 'sm' }, edits: view.iri };
  // Preview, for an object holding a world description: opens its preview world in a new tab (design system spec 4.4).
  const building = Boolean(options.preview?.building);
  const preview: ViewNode = {
    component: 'Button',
    props: { label: 'Preview', variant: 'secondary', size: 'sm', icon: 'external-link-alt', iconPosition: 'end', isLoading: building, isDisabled: building },
    previews: view.iri,
  };
  // On a change set that changes an overview, for an owner of its type: the overview it would give (4.3, Change sets).
  const seeOverview: ViewNode = { component: 'Button', props: { label: 'See the overview', variant: 'secondary', size: 'sm' }, previews: view.iri };
  const extra = [...(options.editable ? [edit] : []), ...(view.offersPreview ? [preview] : []), ...(view.previewsOverview ? [seeOverview] : [])];
  if (extra.length) {
    const row = actions.find((r) => r[0].component === 'Flex')!;
    const children = row[0].children ?? [];
    // Before Ask, which is always last in the row.
    row[0] = { ...row[0], children: [...children.slice(0, -1), ...extra, children[children.length - 1]] };
  }
  header.push(...actions);
  if (options.preview?.refused?.length) {
    header.push([
      {
        component: 'Alert',
        props: { variant: 'danger', title: 'The preview cannot be opened', isInline: true },
        children: options.preview.refused.map((r) => ({ component: 'Content', props: { label: r } })),
      },
    ]);
  }
  // Under the header, after what the person can do now: where the object is along its lifecycle (design system spec 4.4).
  if (view.journey) header.push([journeyStepper(view.journey)]);

  const tabs = view.links.filter(isTab);
  const named = names(tabs, view.type, (end) => end.pluralLabel);
  const tabNodes: ViewNode[] = [
    { component: 'Tab', props: { eventKey: OVERVIEW_TAB, label: 'Overview' }, children: [options.figure ? figureObjects(options.figure, options) : overview(view, today, options.briefing)] },
    ...tabs.map((end) => ({
      component: 'Tab',
      props: { eventKey: endKey(end), label: named.get(end)!, count: end.objects.length },
      children: [section(view, end, named.get(end)!, { methods: options.related, runs: options.runs, controls: options.controls })],
    })),
    // On an outside agent's own page, its activity, last.
    ...(view.activity ? [{ component: 'Tab', props: { eventKey: ACTIVITY_TAB, label: 'Activity', count: view.activity.commitCount }, children: [activity(view.activity)] }] : []),
  ];

  return {
    pattern: 'object',
    because: `${view.identifier}, as the person may read it: its header, overview and the objects at each relationship end its type has in the ontology`,
    root: group(
      [
        ...(options.notice ? [options.notice] : []),
        stack(header),
        { component: 'Tabs', props: { 'aria-label': `${view.identifier} sections` }, field: OBJECT_TAB_FIELD, children: tabNodes },
      ],
      'gapLg',
    ),
  };
}
