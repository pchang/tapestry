import type { ViewNode, ViewSpec } from '@pablo/pack-patternfly/catalog';
import { DRAFT_LIMITS } from '@pablo/core/ontology/briefingDraft';
import type { BriefingDraft, BriefingView, CommitResult, DraftedOverview, DraftQuestion, ObjectSummary, OverviewAuthoring, OverviewPreview, ProposedOverview } from '../data/client';
import { briefingTiers } from './briefingView';
import { minimizeButton } from './composeView';
import { dialogBody, group, sections } from './layout';
import { flexOf, quietId, text } from './orientView';
import { CHANGES, DRAFT_TIERS, hasRoom, inTier, pathValue, saidOf, TIER_READINGS, typeOf, whatValue, type DraftReading, type DraftTier } from './overviewDraft';
import { inText } from './words';

/**
 * Changing an overview (platform spec 3.3, Briefings; design system spec 4.4, Changing an overview): the questions a role's
 * overview of a type answers, beside that overview of a real object, as drafted or as it is now. The same dialog, without
 * the questions, shows an owner the overview a change set would put in use.
 */

/** The dialog's own fields. What is done to the draft is a field too, filled by the button that does it. */
export const OVERVIEW = { role: 'overviewRole', guidance: 'overviewGuidance', on: 'overviewOn', show: 'overviewShow', does: 'overviewDoes', said: 'overviewSaid', question: 'overviewQuestion' } as const;

export type Shown = 'draft' | 'now';
export type OverviewPreviewState = { status: 'checking' } | { status: 'refused'; reasons: string[] } | { status: 'ready' };

export interface OverviewEditorState {
  authoring: OverviewAuthoring;
  draft: BriefingDraft;
  /** The question open to be changed, by its place in the draft. */
  open?: number;
  /** The last preview, and the draft it was of. */
  seen?: { draft: BriefingDraft; preview: OverviewPreview };
  preview: OverviewPreviewState;
  /** The objects it can be seen on, and the one it is seen on. */
  objects: ObjectSummary[];
  on: string;
  show: Shown;
  /** What the model is at: the whole draft, or one question of it. */
  asking?: 'draft' | number;
  drafted?: Omit<DraftedOverview, 'draft'>;
  /** Whether there is an earlier draft of the person's to go back to. */
  hasEarlier?: boolean;
  /** Why the last thing asked for could not be done. */
  failed?: { title: string; reasons: string[] };
  /** The briefing has moved on since the draft was started. */
  moved?: boolean;
  changed: boolean;
  sending?: boolean;
}

const does = (value: string) => ({ fills: { field: OVERVIEW.does, value } });
const linkTo = (label: string, value: string, extra: Record<string, unknown> = {}): ViewNode => ({ component: 'Button', props: { label, variant: 'link', isInline: true, ...extra }, ...does(value) });
const small = (label: string, value: string, extra: Record<string, unknown> = {}): ViewNode => ({ component: 'Button', props: { label, variant: 'secondary', size: 'sm', ...extra }, ...does(value) });
const heading = (label: string, level: 'h2' | 'h3' = 'h3'): ViewNode => ({ component: 'Title', props: { label, headingLevel: level, size: level === 'h2' ? 'lg' : 'md' } });
const field = (label: string, control: ViewNode | ViewNode[], isRequired = false, helper?: string): ViewNode => ({
  component: 'FormGroup',
  props: { label, ...(isRequired ? { isRequired } : {}) },
  children: [...(Array.isArray(control) ? control : [control]), ...(helper ? [{ component: 'HelperText', children: [{ component: 'HelperTextItem', props: { label: helper } }] } as ViewNode] : [])],
});
const select = (label: string, name: string, choices: { value: string; label: string }[], none?: string): ViewNode => ({
  component: 'FormSelect',
  props: { 'aria-label': label },
  field: name,
  children: [...(none === undefined ? [] : [{ value: '', label: none }]), ...choices].map((c) => ({ component: 'FormSelectOption', props: c })),
});
const input = (label: string, name: string, type: 'text' | 'number' = 'text'): ViewNode => ({ component: 'TextInput', props: { 'aria-label': label, type }, field: name });
const area = (label: string, name: string): ViewNode => ({ component: 'TextArea', props: { 'aria-label': label, autoResize: true }, field: name });
const alert = (variant: 'info' | 'warning' | 'danger', title: string, children: ViewNode[] = [], component: 'h2' | 'h3' = 'h3'): ViewNode => ({ component: 'Alert', props: { variant, title, isInline: true, component }, children });

const TIERS: Record<DraftTier, { title: string; one: string }> = {
  vitalSigns: { title: 'Vital signs', one: 'vital sign' },
  shape: { title: 'Shape', one: 'figure' },
  specifics: { title: 'Specifics', one: 'list' },
};
const READINGS: Record<DraftReading, string> = {
  metric: 'A metric',
  count: 'How many objects',
  share: 'How much of a whole',
  days: 'A number of days',
  spread: 'How objects are spread',
  overTime: 'How many each week or month',
  list: 'The objects themselves',
};

// ---------------------------------------------------------------- one question

const FIELD = (name: string) => `${OVERVIEW.question}${name}`;

/** The open question's fields, as the form holds them. */
export function questionValues(q: DraftQuestion): Record<string, string> {
  return Object.fromEntries(
    Object.entries({
      tier: q.tier, reading: q.reading, label: q.label, comment: q.comment, why: q.why,
      metric: q.metric ?? '', what: whatValue(q), along: pathValue(q.along), outOf: q.outOf ? pathValue(q.outOf) : '', numberAsOf: q.numberAsOf ?? '', pastDue: q.pastDue ?? '',
      spreadBy: q.spreadBy ? pathValue(q.spreadBy) : '', states: (q.states ?? []).join(' '), changedTo: (q.changedTo ?? []).join(' '),
      countedBy: q.onDate ?? (q.reading === 'overTime' ? CHANGES : ''), period: q.period ?? 'month',
      watchAt: q.watchAt === undefined ? '' : String(q.watchAt), riskAt: q.riskAt === undefined ? '' : String(q.riskAt), moreIsBetter: q.moreIsBetter ? 'yes' : '',
    }).map(([k, v]) => [FIELD(k), v]),
  );
}

/** What a question reads, chosen from the draft's material and nothing else, by what its reading takes. */
function reads(q: DraftQuestion, { material }: OverviewAuthoring): ViewNode[] {
  const type = typeOf(q, material);
  const parts: ViewNode[] = [];
  const things = type ? inText(type.pluralLabel) : 'objects';
  if (q.reading === 'metric') {
    parts.push(field('Metric', select('Metric', FIELD('metric'), material.metrics.map((m) => ({ value: m.iri, label: m.label })), 'Choose a metric'), true));
  } else if (q.reading === 'days') {
    parts.push(field('Counted by', select('Counted by', FIELD('countedBy'), material.dates.map((d) => ({ value: d.iri, label: `Its ${inText(d.label)}` })), material.stage ? `Since its ${inText(material.stage)} last changed` : 'Choose a date')));
  } else {
    const numbers = q.reading === 'share' ? material.numbers.map((n) => ({ value: `number ${n.iri}`, label: `The number recorded: ${inText(n.label)}` })) : [];
    parts.push(field('Of what', select('Of what', FIELD('what'), [...numbers, ...material.types.map((t) => ({ value: `type ${t.iri}`, label: t.pluralLabel }))], 'Choose what it is about'), true));
    // Asked only when there is more than one way to them.
    if (type && type.ways.length > 1) parts.push(field(`Which ${things}`, select(`Which ${things}`, FIELD('along'), type.ways.map((w) => ({ value: pathValue(w.steps), label: `${w.label} (${w.objects})` })))));
  }
  if (q.reading === 'share') {
    if (q.number && material.dates.length) parts.push(field('Recorded as of', select('Recorded as of', FIELD('numberAsOf'), material.dates.map((d) => ({ value: d.iri, label: d.label })), 'No date')));
    parts.push(field('Out of', select('Out of', FIELD('outOf'), material.wholes.map((w) => ({ value: pathValue(w.steps), label: w.label })), q.number ? 'Choose a number' : `All of the ${things}`), Boolean(q.number)));
  }
  if (q.reading === 'spread' && type) parts.push(field('Spread by', select('Spread by', FIELD('spreadBy'), type.spreads.map((s) => ({ value: pathValue(s.steps), label: s.label })), 'Choose what to spread them by'), true));
  if (q.reading === 'overTime' && type) {
    parts.push(
      field('Counted on', select('Counted on', FIELD('countedBy'), [{ value: CHANGES, label: 'The day it reached a state' }, ...type.dates.map((d) => ({ value: d.iri, label: `Its ${inText(d.label)}` }))])),
      { component: 'FormGroup', props: { label: 'For each', role: 'radiogroup', isInline: true }, children: [['week', 'Week'], ['month', 'Month']].map(([value, label]) => ({ component: 'Radio', props: { label, name: FIELD('period'), value }, field: FIELD('period') })) },
    );
    if (!q.onDate) parts.push(...stateGroups(type.states, 'changedTo', 'When its'));
  }
  if (type && q.reading !== 'overTime') {
    const narrowing = [
      ...stateGroups(type.states, 'states', 'Only those whose'),
      ...(type.dates.length ? [field('Only those past their', select('Only those past their', FIELD('pastDue'), type.dates.map((d) => ({ value: d.iri, label: d.label })), 'Any'))] : []),
    ];
    if (narrowing.length) {
      parts.push(q.states?.length || q.pastDue ? group(narrowing, 'gapMd') : { component: 'ExpandableSection', props: { toggleTextCollapsed: `Only some of the ${things}`, toggleTextExpanded: `Hide which of the ${things}` }, children: narrowing });
    }
  }
  if (['metric', 'count'].includes(q.reading) || (q.reading === 'days' && !q.onDate)) {
    const [on, risk] = q.moreIsBetter ? ['On watch at this or fewer', 'At risk at this or fewer'] : ['On watch at this or more', 'At risk at this or more'];
    parts.push(field(on, input(on, FIELD('watchAt'), 'number')), field(risk, input(risk, FIELD('riskAt'), 'number')));
    if (q.reading !== 'days') parts.push({ component: 'FormGroup', props: { label: 'Which way is better', role: 'group' }, children: [{ component: 'Checkbox', props: { label: 'More is better', value: 'yes' }, field: FIELD('moreIsBetter') }] });
  }
  return parts;
}

const stateGroups = (states: { label: string; values: { iri: string; label: string }[] }[], name: string, before: string): ViewNode[] =>
  states.map((s) => ({
    component: 'FormGroup',
    props: { label: `${before} ${inText(s.label)} is`, role: 'group', isInline: true },
    children: s.values.map((v) => ({ component: 'Checkbox', props: { label: v.label, value: v.iri }, field: FIELD(name) })),
  }));

const problemList = (problems: string[]): ViewNode[] => (problems.length ? [{ component: 'HelperText', children: problems.map((p) => ({ component: 'HelperTextItem', props: { label: p, variant: 'error' } })) }] : []);

/** The question being changed: what it is called and why it is asked, what it reads, and a way to have the model change it. */
function openQuestion(s: OverviewEditorState, index: number, problems: string[]): ViewNode {
  const q = s.draft.questions[index];
  const places = inTier(s.draft, q.tier).map((x) => x.index);
  const place = places.indexOf(index);
  const busy = s.asking !== undefined;
  return {
    component: 'Card',
    props: { isCompact: true },
    children: [
      { component: 'CardTitle', props: { label: q.label || `A new ${TIERS[q.tier].one}`, component: 'h4' } },
      {
        component: 'CardBody',
        children: [
          group([
            {
              component: 'Form',
              children: [
                field('Shown as', select('Shown as', FIELD('reading'), TIER_READINGS[q.tier].map((r) => ({ value: r, label: READINGS[r] })))),
                ...asFormParts(reads(q, s.authoring)),
                field('Name', input('Name', FIELD('label')), true),
                field('What it counts', area('What it counts', FIELD('comment')), true),
                field(`Why the ${s.authoring.material.role.label} needs it`, area(`Why the ${s.authoring.material.role.label} needs it`, FIELD('why'))),
              ],
            },
            ...(s.authoring.drafts
              ? [{ component: 'Form', children: [field('Or say what is wrong with it', area('Or say what is wrong with it', OVERVIEW.said))] } as ViewNode, flexOf([small('Change it with AI', `ask:${index}`, { isDisabled: busy, isLoading: s.asking === index })])]
              : []),
            flexOf([
              small('Done', 'close'),
              ...(place > 0 ? [small('Move up', `up:${index}`)] : []),
              ...(place < places.length - 1 ? [small('Move down', `down:${index}`)] : []),
              ...DRAFT_TIERS.filter((t) => t !== q.tier && TIER_READINGS[t].includes(q.reading) && hasRoom(s.draft, t)).map((t) => small(`Move to ${inText(TIERS[t].title)}`, `tier:${index}:${t}`)),
              small('Take out', `out:${index}`),
            ]),
            // Last, so that saying what is wrong never draws the fields above afresh while they are typed in.
            ...problemList(problems),
          ], 'gapMd'),
        ],
      },
    ],
  };
}

/** A Form holds fields and sections: a group of fields is laid out as its fields. */
const asFormParts = (parts: ViewNode[]): ViewNode[] => parts.flatMap((n) => (n.component === 'Flex' ? n.children ?? [] : [n]));

const visits = (n: number) => `${n} ${n === 1 ? 'visit' : 'visits'}`;
const openedIn = (f: { shown: number; opened: number }) => (f.opened ? `Opened in ${f.opened} of ${visits(f.shown)}` : `Never opened in ${visits(f.shown)}`);
/** How a question in use was used, while it still has the name it is used by. */
const useOf = (s: OverviewEditorState, q: DraftQuestion) => s.authoring.use?.figures.find((f) => f.shown && f.label === q.label);

/** How the role uses the overview it is given now, but for what is said beside each question (platform spec 3.3, Improved from use). */
function usedPart(s: OverviewEditorState): ViewNode {
  const { use, material } = s.authoring;
  const role = material.role.label;
  if (!use) return text(`How the ${role} uses it is counted once three people have read it, and never for one person.`, 'small');
  const elsewhere = use.figures.filter((f) => f.shown && !s.draft.questions.some((q) => q.label === f.label));
  return group([
    text(`Used in ${visits(use.visits)} by three people or more. ${use.asked ? `In ${use.asked} of them, someone went on to ask about it${use.about.length ? `, and the answers drew on ${names(use.about.map((t) => `${inText(t.pluralLabel)} (${t.visits})`), 'and')}` : ''}.` : 'Nobody went on to ask about it.'}`, 'small'),
    ...elsewhere.map((f) => text(f.label.endsWith('?') ? `${f.label} ${openedIn(f)}` : `${f.label}: ${openedIn(f).toLowerCase()}`, 'small')),
  ], 'gapXs');
}

function tierSection(s: OverviewEditorState, tier: DraftTier): ViewNode {
  const { material } = s.authoring;
  const rows = inTier(s.draft, tier).map(({ question, index }): ViewNode => {
    const problems = problemsOf(s, question);
    if (s.open === index) return openQuestion(s, index, problems);
    const used = useOf(s, question);
    return group([
      { component: 'Flex', props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsBaseline' } }, children: [linkTo(question.label || `A new ${TIERS[tier].one}`, `open:${index}`), quietId(saidOf(question, material))] },
      ...(question.why ? [text(question.why, 'small')] : []),
      ...(used ? [text(openedIn(used), 'small')] : []),
      ...problemList(problems),
    ], 'gapXs');
  });
  return group([
    heading(TIERS[tier].title),
    ...(rows.length ? rows : [text('Nothing here yet.')]),
    ...(hasRoom(s.draft, tier) ? [flexOf([small(`Add a ${TIERS[tier].one}`, `add:${tier}`)])] : [text(`At most ${inTier(s.draft, tier).length} fit here.`, 'small')]),
  ], 'gapMd');
}

/** What the last preview said is wrong with a question, while it is still the question it was. */
const problemsOf = (s: OverviewEditorState, q: DraftQuestion) => {
  const index = s.seen?.draft.questions.indexOf(q) ?? -1;
  return index < 0 ? [] : (s.seen!.preview.problems.questions[index] ?? []);
};

// ---------------------------------------------------------------- the overview, as a sample

/** An overview drawn as it will be, with nothing in it to choose: its links are their words, and its tiles are not buttons. */
export function still(node: ViewNode): ViewNode {
  const { fills, opens, children, ...rest } = node;
  if (node.component === 'Button' && (fills || opens)) {
    const { label, chartColor } = node.props as { label: string; chartColor?: string };
    return { component: 'Content', props: { label, ...(chartColor ? { chartColor } : {}) } };
  }
  return { ...rest, ...(children ? { children: children.map(still) } : {}) };
}

const sample = (b: BriefingView): ViewNode => ({
  component: 'Card',
  props: { isCompact: true },
  // Why this overview is about the one in use; what is drafted is said beside it.
  children: [{ component: 'CardBody', children: [sections(briefingTiers({ ...b, mayChange: undefined }, '', undefined, false).map(still))] }],
});

/** The overview of an object: the draft's, or the one in use, by the person's choice. */
function previewPart({ role, objects, show, seen, preview, draft }: {
  draft: BriefingDraft;  role: string; objects: ObjectSummary[]; show: Shown; seen?: OverviewPreview; preview: OverviewPreviewState }): ViewNode {
  const b = show === 'now' ? seen?.now : seen?.draft;
  return group([
    heading('What they see', 'h2'),
    ...(objects.length ? [{ component: 'Form', children: [field('Seen on', select('Seen on', OVERVIEW.on, objects.map((o) => ({ value: o.iri, label: `${o.identifier} · ${o.title}` }))))] } as ViewNode] : []),
    {
      component: 'ToggleGroup',
      props: { 'aria-label': 'Which overview', isCompact: true },
      children: [
        { component: 'ToggleGroupItem', props: { value: 'draft', text: 'As drafted' }, field: OVERVIEW.show },
        { component: 'ToggleGroupItem', props: { value: 'now', text: 'As it is now' }, field: OVERVIEW.show },
      ],
    },
    text(`With what you may read, which may differ from what the ${role} may.`, 'small'),
    ...(preview.status === 'refused' ? [alert('danger', 'It cannot be shown', preview.reasons.map((r) => text(r)))] : []),
    ...(b && show === 'draft' ? notShown(draft, b) : []),
    ...(b ? [sample(b)] : seen && show === 'now' ? [text(`The ${role} is given no briefing on these now.`)] : preview.status === 'checking' ? [{ component: 'Spinner', props: { size: 'lg', 'aria-valuetext': 'Drawing the overview' } } as ViewNode] : []),
  ], 'gapMd');
}

/** What a draft asks that this overview does not show: it may be empty here, or not for the person looking to read. */
function notShown(draft: BriefingDraft, b: BriefingView): ViewNode[] {
  const drawn = new Set([b.vitalSigns, b.shape, b.specifics].flatMap((t) => [...t.shown, ...t.more]).map((f) => f.label));
  const missing = draft.questions.filter((q) => q.label && !drawn.has(q.label)).map((q) => q.label);
  return missing.length ? [text(`Not shown here: ${missing.join('; ')}. There is nothing to show on this one, or you may not read it.`, 'small')] : [];
}

const beside = (left: ViewNode, right: ViewNode): ViewNode => ({
  component: 'Grid',
  props: { hasGutter: true },
  children: [
    { component: 'GridItem', props: { span: 12, lg: 5 }, children: [left] },
    { component: 'GridItem', props: { span: 12, lg: 7, staysInView: true }, children: [right] },
  ],
});

// ---------------------------------------------------------------- the dialogs

export const overviewTitle = (typeLabel: string) => `Change the overview: ${typeLabel}`;
const names = (all: string[], last: string) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} ${last} ${all.at(-1)}` : all[0]);

/** Who decides on it and who puts it in use, before it is sent (platform spec 3.3, Who approves it). */
function sendingPart({ authoring, draft }: OverviewEditorState): ViewNode[] {
  const { approvers, appliers, blocked } = authoring.sending;
  if (blocked.length) return [alert('warning', 'It cannot be sent for approval', blocked.map((b) => text(b)))];
  return [text(`${names(approvers, 'or')} approves it, then ${names(appliers, 'or')} puts it in use. Until then the ${authoring.roles.find((r) => r.role === draft.role)?.label ?? 'role'}’s overview stays as it is.`)];
}

export const mayBeSent = (s: OverviewEditorState) =>
  s.asking === undefined && !s.sending && !s.moved && s.changed && !s.authoring.sending.blocked.length && s.preview.status === 'ready' && s.seen?.draft === s.draft &&
  !s.seen.preview.problems.draft.length && !s.seen.preview.problems.questions.some((p) => p.length);

export function buildOverviewEditor(s: OverviewEditorState): ViewSpec {
  const { authoring, draft } = s;
  const role = authoring.material.role.label;
  const things = inText(authoring.pluralLabel);
  const { startedFrom: from } = authoring;
  const ownProblems = s.seen?.draft === draft ? s.seen.preview.problems.draft : [];
  // What comes and goes is kept in one place, so a field being typed in below is never drawn afresh and never loses the focus.
  const news: ViewNode[] = [];
  if (s.moved) news.push(alert('warning', 'It has changed since you started', [text(`Another version for the ${role} is in use now, so this one cannot be sent.`), flexOf([small('Start again from the one in use', 'again')])]));
  if (authoring.drafts) {
    news.push(
      flexOf([small('Draft with AI', 'draft', { isDisabled: s.asking !== undefined, isLoading: s.asking === 'draft' }), ...(s.hasEarlier ? [linkTo('Go back to what I had', 'back')] : [])]),
      text(s.asking === 'draft' ? `Drafting for the ${role}. It is checked before you see it, so this can take a few minutes. You can set it aside meanwhile.` : `A model drafts it from what the ontology says of ${things} and of the ${role}, ${authoring.use ? 'from how they use it now, ' : ''}and is never given a record.`, 'small'),
    );
  }
  if (s.failed) news.push(alert('danger', s.failed.title, s.failed.reasons.map((r) => text(r))));
  if (s.drafted) {
    news.push(
      { component: 'Flex', props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' } }, children: [{ component: 'Tooltip', props: { content: `Drafted by ${s.drafted.model}` }, children: [{ component: 'Label', props: { label: 'Drafted by AI', color: 'purple', isCompact: true } }] }] },
      ...(s.drafted.leftOut.length ? [alert('info', 'Left out, since they did not pass the checks', s.drafted.leftOut.map((l) => text(`${l.label}: ${l.problems.join('. ')}`)))] : []),
    );
  }
  const editor: ViewNode[] = [
    group([
      heading('What it answers', 'h2'),
      {
        component: 'Form',
        children: [
          field('For the', select('For the', OVERVIEW.role, authoring.roles.map((r) => ({ value: r.role, label: r.label }))), false,
            from.reference ? `Now given ${from.label}, as anyone is on ${things}` : `Now given ${from.label}, version ${from.version}`),
        ],
      },
      usedPart(s),
      ...news,
    ], 'gapMd'),
  ];
  editor.push(
    { component: 'Form', children: [field('Guidance: what matters most, and why', area('Guidance: what matters most, and why', OVERVIEW.guidance), true, `At most ${DRAFT_LIMITS.guidance} characters. A model that words the overview’s opening sentence reads it.`)] },
    ...DRAFT_TIERS.map((t) => tierSection(s, t)),
  );
  if (ownProblems.length) editor.push(group(problemList(ownProblems)));
  editor.push(group(sendingPart(s)));
  const title = overviewTitle(authoring.typeLabel);
  return {
    pattern: 'fill-in',
    because: 'An owner of the type changes how a role is briefed on it (platform spec 3.3, Briefings)',
    root: {
      component: 'Modal',
      props: { variant: 'large', 'aria-label': title },
      children: [
        { component: 'ModalHeader', props: { title, description: `How a role is briefed on ${things}` }, children: [minimizeButton] },
        { component: 'ModalBody', children: [beside(sections(editor), previewPart({ role, objects: s.objects, show: s.show, draft: s.seen?.draft ?? draft, seen: s.seen?.preview, preview: s.preview }))] },
        {
          component: 'ModalFooter',
          children: [
            { component: 'Button', props: { label: 'Send for approval', variant: 'primary', isDisabled: !mayBeSent(s), isLoading: Boolean(s.sending) }, intent: 'submit' },
            { component: 'Button', props: { label: s.changed ? 'Discard draft' : 'Cancel', variant: 'link' }, intent: 'discard' },
          ],
        },
      ],
    },
  };
}

/** The overview a change set would put in use, for an owner of its type to look at before deciding. */
export function buildProposedOverview(proposed: ProposedOverview, state: { on: string; show: Shown; seen?: OverviewPreview; preview: OverviewPreviewState }): ViewSpec {
  const title = `The overview it would give the ${proposed.roleLabel}`;
  const reasons = proposed.draft.questions.filter((q) => q.why);
  return {
    pattern: 'fill-in',
    because: 'An owner of the type sees a proposed overview before deciding on it (platform spec 3.3, Who approves it)',
    root: {
      component: 'Modal',
      props: { variant: 'large', 'aria-label': title },
      children: [
        { component: 'ModalHeader', props: { title, description: `When they open one of the ${inText(proposed.pluralLabel)}` } },
        {
          component: 'ModalBody',
          children: [
            beside(
              dialogBody([
                [heading('Guidance', 'h2'), ...proposed.draft.guidance.split(/\n+/).filter((l) => l.trim()).map((l) => text(l.replace(/^[-*]\s+/, '')))],
                ...(reasons.length
                  ? [[heading('Why it asks what it asks', 'h2'), { component: 'DescriptionList', props: { isCompact: true }, children: reasons.map((q) => ({ component: 'DescriptionListGroup', children: [{ component: 'DescriptionListTerm', props: { label: q.label } }, { component: 'DescriptionListDescription', children: [text(q.why)] }] })) } as ViewNode]]
                  : []),
              ]),
              previewPart({ role: proposed.roleLabel, objects: proposed.objects, show: state.show, draft: proposed.draft, seen: state.seen, preview: state.preview }),
            ),
          ],
        },
        { component: 'ModalFooter', children: [{ component: 'Button', props: { label: 'Close', variant: 'primary' }, intent: 'cancel' }] },
      ],
    },
  };
}

/** What was sent, and who has it now. */
export function sentNotice(authoring: OverviewAuthoring, result: CommitResult): ViewNode {
  return {
    component: 'Alert',
    props: { variant: 'success', title: `The overview for the ${authoring.material.role.label} is sent for approval`, isInline: true, component: 'p' },
    children: [
      text(`${names(authoring.sending.approvers, 'or')} decides on it. Nobody’s overview changes until it is put in use.`),
      ...(result.created[0] ? [flexOf([{ component: 'Button', props: { label: 'See the change set', variant: 'link', isInline: true }, opens: result.created[0] }])] : []),
    ],
  };
}
