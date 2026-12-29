import { proposedFor, proposedSection, suggestedMark, type ProposalState } from './proposalView';
import type { ViewNode, ViewSpec } from '@pablo/pack-patternfly/catalog';
import type { CommitResult, ConversationView, DraftView, MethodComposition, ObjectView, RunView, StepChoice } from '../data/client';
import type { ComposedInput, StructureImpact } from '@pablo/core/gateway/gateway';
import type { Need } from '@pablo/core/ontology/methods';
import type { Progress } from '../processes/processes';
import { dialogBody } from './layout';
import { checkBrandColor, normalHex, refusalOf } from '@pablo/core/design/palette';
import { joinsSections, parseJoins, parseWorldDescription, worldDescriptionSections } from './worldDescriptionView';

/**
 * The Confirm and Fill in patterns (design system spec 5.1), as view specs. The pattern is fixed by the
 * method's archetype; only the content comes from the method, the object and the gateway's preview.
 */

/** The archetypes built so far. Tasks of other archetypes are shown as text until their pattern exists. */
export const BUILT_ARCHETYPES = new Set(['Confirm', 'Fill in', 'Choose an object', 'Compare and decide', 'Review and sign', 'Start and track', 'Review a draft', 'Talk it through']);

/** The field that searches an object input's choices, such as "valueSetSearch". It is never an input. */
export const SEARCH_SUFFIX = 'Search';
/** Above this many choices, an object input gets a search field that narrows them. */
const SEARCH_FROM = 8;

/** The field the signer types their name into (design system spec 5.1, Review and sign). Not a method input. */
export const SIGNATURE_FIELD = 'signatureName';

/** Archetypes whose pattern takes the place of the view, rather than opening over it (design system spec 5.1). */
export const PAGE_ARCHETYPES = new Set(['Compare and decide', 'Review a draft']);

/** The field that holds a draft's text while the person edits it (design system spec 5.1, Review a draft). Not a method input. */
export const DRAFT_FIELD = 'draftText';

export type PreviewState =
  | { status: 'incomplete' }
  | { status: 'checking' }
  | { status: 'ready'; preview: Omit<CommitResult, 'commit'> }
  /** Needs you (design system spec 5.1): the gateway's reasons, with what clears each where the ontology says. */
  | { status: 'refused'; reasons: string[]; needs?: Need[] };

const text = (label: string, component?: 'p' | 'small' | 'blockquote'): ViewNode => ({ component: 'Content', props: component ? { label, component } : { label } });
const stack = (items: ViewNode[][]): ViewNode => ({ component: 'Stack', props: { hasGutter: true }, children: items.map((children) => ({ component: 'StackItem', children })) });
/** Up to this many values show as radio buttons; more as a select (design system spec 5.1). */
const MAX_RADIOS = 5;

/**
 * The fields for an input: one for most, and for permissions (platform spec 3.3, Changing what a holding grants) one
 * group of checkboxes per object type, headed by the type's name, side by side so each type reads as a row
 * (design system spec 5.1). Every group's checkboxes share the input's field.
 */
export function fieldsFor(input: ComposedInput, values: Record<string, string> = {}, proposal?: ProposalState, choice?: StepChoice): ViewNode[] {
  if (!input.permissions) return [fieldFor(input, values, proposal, choice)];
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const c of input.choices ?? []) groups.set(c.group ?? input.label, [...(groups.get(c.group ?? input.label) ?? []), c]);
  const asGroup = ([group, choices]: [string, { value: string; label: string }[]]): ViewNode => ({
    component: 'FormGroup',
    props: { label: group, role: 'group', isInline: true },
    children: choices.map((c) => ({ component: 'Checkbox', props: { label: c.label, value: c.value }, field: input.name })),
  });
  // The types the holding acts on as it stands are shown: those where it may do more than read. The types it only reads,
  // and those it does not reach, are collapsed, since most changes leave them as they are. A type stays where it started
  // while the person checks and unchecks, so nothing moves under their pointer.
  const granted = new Set((input.default ?? '').split(' ').filter(Boolean));
  const reached = (choices: { value: string }[]) => choices.some((c) => c.value.startsWith('mayAccess@') && granted.has(c.value));
  const actsOn = (choices: { value: string }[]) => choices.some((c) => !c.value.startsWith('mayAccess@') && granted.has(c.value));
  const all = [...groups];
  const shown = all.filter(([, c]) => reached(c) && actsOn(c));
  const sections = [
    { rest: all.filter(([, c]) => reached(c) && !actsOn(c)), what: 'it only reads' },
    { rest: all.filter(([, c]) => !reached(c)), what: 'it does not reach' },
  ];
  return [
    ...shown.map(asGroup),
    ...sections
      .filter(({ rest }) => rest.length)
      .map(({ rest, what }): ViewNode => ({
        component: 'ExpandableSection',
        props: { toggleTextCollapsed: `Show ${rest.length} ${rest.length === 1 ? 'type' : 'types'} ${what}`, toggleTextExpanded: `Hide the types ${what}` },
        children: rest.map(asGroup),
      })),
  ];
}

export function fieldFor(input: ComposedInput, values: Record<string, string> = {}, proposal?: ProposalState, choice?: StepChoice): ViewNode {
  // A proposal for the person's judgment is a Recommendation under the field, never chosen for them (design system spec 5.1).
  // One option taken (design system spec 5.1, Uses a problem class adds): the only one that qualifies, said under the field.
  const recommended = input.judgment ? recommendationFor(input, proposal) : choice?.taken.some((t) => t.input === input.name) ? [onlyOne] : [];
  const group = (children: ViewNode[], role?: 'radiogroup' | 'group'): ViewNode => ({
    component: 'FormGroup',
    // Radio buttons sit side by side, so each has room to be tapped (WCAG 2.2 target size).
    props: { label: input.label, isRequired: !input.optional, ...(role === 'radiogroup' ? { role, isInline: true } : role ? { role } : {}) },
    children: [...children, ...recommended],
  });
  if (input.reason) return group(reasonField(input, proposal));
  if (input.choices && !input.choices.length) {
    // Nothing to choose from yet: the field keeps its label and says so, so the form still opens (design system spec 5.1).
    return group([{ component: 'HelperText', children: [{ component: 'HelperTextItem', props: { label: 'None to choose from yet' } }] }]);
  }
  if ((input.kind === 'choice' || input.kind === 'object') && input.many && input.choices) {
    // Many values, or many objects: one checkbox per value, stacked so each label reads in full (design system spec 5.1).
    return group(input.choices!.map((c) => ({ component: 'Checkbox', props: { label: c.label, value: c.value }, field: input.name })), 'group');
  }
  if (input.kind === 'choice' && (input.choices?.length ?? 0) <= MAX_RADIOS) {
    return group(
      input.choices!.map((c) => ({ component: 'Radio', props: { label: c.label, name: input.name, value: c.value }, field: input.name })),
      'radiogroup',
    );
  }
  if (input.choices) {
    // An object gives a searchable list (design system spec 5.1): a search field narrows the choices as it is typed,
    // and the one chosen always stays in the list.
    const searchable = input.kind === 'object' && input.choices.length > SEARCH_FROM;
    const words = searchable ? (values[`${input.name}${SEARCH_SUFFIX}`] ?? '').trim().toLowerCase() : '';
    const shown = words ? input.choices.filter((c) => c.value === values[input.name] || c.label.toLowerCase().includes(words)) : input.choices;
    return group([
      ...(searchable
        ? [
            { component: 'TextInput', props: { 'aria-label': `Search ${input.label.toLowerCase()}`, type: 'search' }, field: `${input.name}${SEARCH_SUFFIX}` } as ViewNode,
          ]
        : []),
      {
        component: 'FormSelect',
        props: { 'aria-label': input.label, isRequired: !input.optional },
        field: input.name,
        children: [
          { component: 'FormSelectOption', props: { value: '', label: words ? `Choose from ${shown.length} of ${input.choices.length}` : `Choose ${input.label.toLowerCase()}` } },
          ...shown.map((c) => ({ component: 'FormSelectOption', props: { value: c.value, label: c.label } })),
        ],
      },
    ]);
  }
  const isRequired = !input.optional;
  if (input.kind === 'color') return group(colorField(input, values[input.name] ?? '', isRequired));
  // A logo is an SVG, kept as its text; any other file is refused, naming it (design system spec 5.1, A variation's form).
  if (input.kind === 'svg') return group([{ component: 'FileUpload', props: { 'aria-label': input.label, isRequired, accept: 'svg' }, field: input.name }]);
  if (input.kind === 'file') return group([{ component: 'FileUpload', props: { 'aria-label': input.label, isRequired }, field: input.name }]);
  if (input.kind === 'url') return group([{ component: 'TextInput', props: { 'aria-label': input.label, type: 'url', isRequired }, field: input.name }]);
  if (input.kind === 'number') return group([{ component: 'TextInput', props: { 'aria-label': input.label, type: 'number', isRequired }, field: input.name }]);
  if (input.kind === 'date') return group([{ component: 'TextInput', props: { 'aria-label': input.label, type: 'date', isRequired }, field: input.name }]);
  if (input.kind === 'line') return group([{ component: 'TextInput', props: { 'aria-label': input.label, type: 'text', isRequired }, field: input.name }]);
  return group([{ component: 'TextArea', props: { 'aria-label': input.label, isRequired }, field: input.name }]);
}

const onlyOne: ViewNode = { component: 'HelperText', children: [{ component: 'HelperTextItem', props: { label: 'The only one that qualifies' } }] };

/** Who chose a run's steps, as the section's last line: the rules, a pin, or a model, marked as AI. */
function chosenBy(choice: StepChoice): ViewNode[] {
  if (choice.chosenBy === 'model') {
    const mark: ViewNode = { component: 'Label', props: { label: 'Suggested by AI', color: 'purple', isCompact: true } };
    return [{ component: 'Flex', props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' } }, children: [{ component: 'Tooltip', props: { content: `Chosen by ${choice.model}` }, children: [mark] }] }];
  }
  return [text(choice.chosenBy === 'pinned' ? 'Pinned to the rules' : 'By the rules', 'small'), ...(choice.reason ? [text(choice.reason, 'small')] : [])];
}

/**
 * Why you're asked this (design system spec 5.1, Uses a problem class adds): a collapsed section at the end of the body,
 * each step's class with why, then who chose them. Left out until the steps are chosen.
 */
export function whySection(choice?: StepChoice): ViewNode[] {
  if (!choice?.steps.length) return [];
  return [
    {
      component: 'ExpandableSection',
      props: { toggleTextCollapsed: 'Why you’re asked this', toggleTextExpanded: 'Why you’re asked this' },
      children: [
        {
          component: 'Flex',
          props: { direction: { default: 'column' }, gap: { default: 'gapSm' } },
          children: [
            {
              component: 'DescriptionList',
              props: { isCompact: true },
              children: choice.steps.map((step) => ({
                component: 'DescriptionListGroup',
                children: [
                  { component: 'DescriptionListTerm', props: { label: step.label } },
                  { component: 'DescriptionListDescription', children: [text(step.why)] },
                ],
              })),
            },
            ...chosenBy(choice),
          ],
        },
      ],
    },
  ];
}

/**
 * Needs you (design system spec 5.1, Uses a problem class adds): why the method cannot run, each reason followed by what
 * clears it where the ontology says, such as Answer query for a query not yet answered.
 */
export function needsYouAlert(composition: MethodComposition, reasons: string[], needs: Need[] = []): ViewNode {
  return {
    component: 'Alert',
    props: { variant: 'danger', title: `${composition.label} cannot run`, isInline: true, component: 'h3' },
    children: reasons.flatMap((r) => {
      const clears = needs.find((n) => n.reason === r)?.clearedBy ?? [];
      return [text(r), ...(clears.length ? [text(`What clears it: ${clears.map((c) => c.label).join(', ')}`, 'small')] : [])];
    }),
  };
}

/**
 * Give a reason (design system spec 5.1, Uses): a text area in the person's own words, whatever the input's kind, never
 * pre-filled; a wording a skill proposes sits under it as a suggestion, with Use this to put it in the field.
 */
function reasonField(input: ComposedInput, proposal?: ProposalState): ViewNode[] {
  const suggested = proposedFor(proposal, input.name);
  return [
    { component: 'TextArea', props: { 'aria-label': input.label, isRequired: !input.optional }, field: input.name },
    { component: 'HelperText', children: [{ component: 'HelperTextItem', props: { label: 'In your own words. It is recorded with the change.' } }] },
    ...(suggested
      ? [
          {
            component: 'Flex',
            props: { direction: { default: 'column' }, gap: { default: 'gapXs' }, alignItems: { default: 'alignItemsFlexStart' } },
            children: [
              suggestedMark(suggested.proposal),
              text(suggested.value.valueLabel),
              { component: 'Button', props: { label: 'Use this', variant: 'link', isInline: true }, fills: { field: input.name, value: suggested.value.value } },
            ],
          } as ViewNode,
        ]
      : []),
  ];
}

/** Recommendation (design system spec 5.1, Uses): the mark, "Recommended:" and the value, then the skill's reasoning. */
function recommendationFor(input: ComposedInput, proposal?: ProposalState): ViewNode[] {
  const recommended = proposedFor(proposal, input.name);
  if (!recommended) return [];
  return [
    {
      component: 'Flex',
      props: { direction: { default: 'column' }, gap: { default: 'gapXs' }, alignItems: { default: 'alignItemsFlexStart' } },
      children: [
        suggestedMark(recommended.proposal),
        text(`Recommended: ${recommended.value.valueLabel}`),
        ...(recommended.proposal.reasoning ? [text(recommended.proposal.reasoning, 'small')] : []),
      ],
    },
  ];
}

/**
 * Irreversible commit (design system spec 5.1, Uses): where the method's steps reach a point of no return, a warning
 * before the action that the change can't be undone.
 */
export function irreversibleNotice(composition: MethodComposition): ViewNode[] {
  if (!composition.steps.some((s) => s.problemClass.endsWith('#PointOfNoReturn'))) return [];
  return [
    {
      component: 'Alert',
      props: { variant: 'warning', title: "This can't be undone", isInline: true, component: 'h2' },
      children: [text('There is no method that reverses it.')],
    },
  ];
}

/**
 * A brand color (design system spec 5.1, A variation's form): a swatch of it beside its value, and as soon as it is a whole
 * color, its contrast checked as the gateway checks it. A refused color says which pair fails and by how much, and offers
 * the nearest that passes, which Use puts in the field.
 */
function colorField(input: ComposedInput, raw: string, isRequired: boolean): ViewNode[] {
  const value = raw.trim();
  const digits = value.replace(/^#/, '');
  const color = digits.length === 6 ? normalHex(value) : undefined;
  const check = color ? checkBrandColor(color) : undefined;
  const refusal =
    value && !color && (digits.length > 6 || /[^0-9a-f]/i.test(digits))
      ? `${input.label} must be a hex color, such as #0F766E: ${value} is not one`
      : check?.failures.length
        ? refusalOf(check)
        : undefined;
  return [
    { component: 'TextInput', props: { 'aria-label': input.label, type: 'text', isRequired, swatch: true, ...(refusal ? { validated: 'error' } : {}) }, field: input.name },
    ...(refusal ? [{ component: 'HelperText', children: [{ component: 'HelperTextItem', props: { label: refusal, variant: 'error' } }] } as ViewNode] : []),
    ...(check?.nearest
      ? [{ component: 'Button', props: { label: `Use ${check.nearest.toUpperCase()}`, variant: 'link', isInline: true }, fills: { field: input.name, value: check.nearest } } as ViewNode]
      : []),
  ];
}

/** One line per change the person will recognize: the object's own values, related objects, and new objects. */
export function changeLines(
  composition: MethodComposition,
  preview: Omit<CommitResult, 'commit'>,
  // In a batch each object is previewed alone, so a new object's identifier is not yet known: it is named by its type.
  options: { unnumbered?: boolean } = {},
): { term: string; value: string }[] {
  const created = new Set(preview.created);
  const lines: { term: string; value: string }[] = [];
  for (const c of preview.changes) {
    if (created.has(c.subject)) continue;
    const term = c.subject === composition.object.iri ? c.propertyLabel : `${c.subjectLabel} ${c.propertyLabel}`;
    lines.push({ term, value: c.oldLabel && c.newLabel ? `${c.oldLabel} → ${c.newLabel}` : c.newLabel ? `set to ${c.newLabel}` : `${c.oldLabel} removed` });
  }
  for (const description of preview.pendingDescriptions) lines.push({ term: 'Recorded for later', value: description });
  for (const description of preview.background ?? []) lines.push({ term: 'In the background', value: description });
  for (const iri of preview.created) {
    const own = preview.changes.filter((c) => c.subject === iri);
    const typeLabel = own.find((c) => c.propertyLabel === 'type')?.newLabel;
    const identifier = options.unnumbered && typeLabel ? `a new ${typeLabel}` : (own[0]?.subjectLabel ?? iri);
    // A name that repeats the object's own, such as a new person's, is said once.
    const details = own.filter((c) => !['type', 'identifier'].includes(c.propertyLabel) && c.newLabel && c.newLabel !== identifier).map((c) => `${c.propertyLabel}: ${c.newLabel}`);
    lines.push({ term: 'Creates', value: [identifier, ...details].join(', ') });
  }
  return lines;
}

function previewSection(composition: MethodComposition, state: PreviewState, prompt = 'Fill in every field to see what will change.'): ViewNode[] {
  const heading: ViewNode = { component: 'Title', props: { label: 'What will change', headingLevel: 'h2', size: 'md' } };
  if (state.status === 'incomplete') return [heading, text(prompt, 'small')];
  if (state.status === 'checking') return [heading, { component: 'Spinner', props: { size: 'md', 'aria-valuetext': 'Checking what will change' } }];
  if (state.status === 'refused') return [heading, needsYouAlert(composition, state.reasons, state.needs)];
  const lines = changeLines(composition, state.preview);
  return [
    heading,
    {
      component: 'DescriptionList',
      props: { isCompact: true },
      children: lines.map((l) => ({
        component: 'DescriptionListGroup',
        children: [
          { component: 'DescriptionListTerm', props: { label: l.term } },
          { component: 'DescriptionListDescription', children: [text(l.value)] },
        ],
      })),
    },
  ];
}

/**
 * The Impact group (design system spec 4.3, Change sets): what changes in the structure, the objects that move, those that
 * would no longer conform, what refers to it, and the ontology's version now and after.
 */
export function impactSection(impact: StructureImpact): ViewNode[] {
  const group = (term: string, children: ViewNode[]): ViewNode => ({
    component: 'DescriptionListGroup',
    children: [{ component: 'DescriptionListTerm', props: { label: term } }, { component: 'DescriptionListDescription', children }],
  });
  const lines = (items: string[], small = false): ViewNode[] => items.map((i) => text(i, small ? 'small' : undefined));
  return [
    { component: 'Title', props: { label: 'Impact', headingLevel: 'h2', size: 'md' } },
    ...(impact.notConforming.length
      ? [{ component: 'Alert', props: { variant: 'danger', title: 'Objects that would no longer conform', isInline: true, component: 'h3' }, children: lines(impact.notConforming) } as ViewNode]
      : []),
    {
      component: 'DescriptionList',
      props: { isCompact: true },
      children: [
        group('What changes in the structure', lines(impact.structure)),
        group('Objects that move', impact.moves.length ? lines(impact.moves.map((m) => `${m.identifier}: ${m.from} → ${m.to}`)) : [text('None')]),
        ...(impact.notConforming.length ? [] : [group('Objects that would no longer conform', [text('None')])]),
        ...(impact.refersTo.length ? [group('What refers to it', lines(impact.refersTo, true))] : []),
      ],
    },
    ...(impact.versions.length ? [{ component: 'Content', props: { label: impact.versions.join('; '), component: 'small', isSubtle: true } } as ViewNode] : []),
  ];
}

export function buildComposeView(composition: MethodComposition, state: PreviewState, submitting = false, minimizable = false, proposal: ProposalState = { status: 'none' }, values: Record<string, string> = {}, choice?: StepChoice): ViewSpec {
  const isConfirm = composition.archetype.label === 'Confirm';
  const isChoose = composition.archetype.label === 'Choose an object';
  const title = `${composition.label} ${composition.object.identifier}`;
  const body: ViewNode[][] = [];
  // A skill's proposal leads the body, before the fields it pre-fills (design system spec 4.3, Proposals from skills).
  const proposed = proposedSection(proposal, composition.inputs);
  if (proposed) body.push(proposed);
  if (composition.inputs.length) body.push([{ component: 'Form', children: composition.inputs.flatMap((i) => fieldsFor(i, values, proposal, choice)) }]);
  body.push(previewSection(composition, state));
  // Deciding on a change to the structure: its impact follows what will change (design system spec 4.3, Change sets).
  const impact = state.status === 'ready' ? state.preview.impact : undefined;
  if (impact) body.push(impactSection(impact));
  const irreversible = irreversibleNotice(composition);
  if (irreversible.length) body.push(irreversible);
  const why = whySection(choice);
  if (why.length) body.push(why);
  const breaks = Boolean(impact?.notConforming.length);
  return {
    pattern: isConfirm ? 'confirm' : isChoose ? 'choose-an-object' : 'fill-in',
    because: `${composition.label} is a ${composition.archetype.label} method (platform spec 5.4)`,
    root: {
      component: 'Modal',
      props: { variant: isConfirm && !impact ? 'small' : 'medium', 'aria-label': title },
      children: [
        modalHeader(title, composition.object.title, minimizable),
        { component: 'ModalBody', children: [dialogBody(body)] },
        {
          component: 'ModalFooter',
          children: [
            { component: 'Button', props: { label: composition.label, variant: 'primary', isDisabled: state.status !== 'ready' || submitting || breaks }, intent: 'submit' },
            { component: 'Button', props: { label: 'Cancel', variant: 'link' }, intent: 'cancel' },
          ],
        },
      ],
    },
  };
}

const RUN_STATUS_WORDS: Record<RunView['status'], string> = { queued: 'waiting to start', running: 'running', succeeded: 'finished', failed: 'failed' };

/** The run's status for a person, such as "Run signal detection on P-101: running". */
export function runTitle(run: RunView): string {
  return `${run.methodLabel} on ${run.objectIdentifier}: ${RUN_STATUS_WORDS[run.status]}`;
}

/** The run as a Progress bar, then its outcome once it ends (design system spec 5.1, Start and track, steps 4 and 5). */
function runSection(run: RunView): ViewNode[] {
  const ended = run.status === 'succeeded' || run.status === 'failed';
  const percent = ended ? 100 : Math.round((run.progress ?? 0) * 100);
  const nodes: ViewNode[] = [
    { component: 'Title', props: { label: 'Progress', headingLevel: 'h2', size: 'md' } },
    {
      component: 'Progress',
      props: {
        value: percent,
        title: runTitle(run),
        measureLocation: ended ? 'none' : 'top',
        valueText: ended ? RUN_STATUS_WORDS[run.status] : `${percent} percent done`,
        ...(ended ? { variant: run.status === 'succeeded' ? 'success' : 'danger' } : {}),
      },
    },
  ];
  if (!ended) {
    nodes.push(text('You can close this and keep working. Notifications will tell you when it ends.', 'small'));
  } else {
    nodes.push({
      component: 'Alert',
      props: { variant: run.status === 'succeeded' ? 'success' : 'danger', title: run.status === 'succeeded' ? `${run.methodLabel} finished` : `${run.methodLabel} failed`, isInline: true, component: 'h3' },
      children: [text(run.message ?? '')],
    });
  }
  return nodes;
}

/**
 * Start and track (design system spec 5.1): a small modal that starts a background run, then follows it.
 * Before the start: any inputs and the preview, with what the run will do. After: the run's progress and outcome.
 */
export function buildStartView(composition: MethodComposition, state: PreviewState, run?: RunView, submitting = false, minimizable = false, proposal: ProposalState = { status: 'none' }, choice?: StepChoice): ViewSpec {
  const title = `${composition.label} ${composition.object.identifier}`;
  const body: ViewNode[][] = [];
  if (run) body.push(runSection(run));
  else {
    const proposed = proposedSection(proposal, composition.inputs);
    if (proposed) body.push(proposed);
    if (composition.inputs.length) body.push([{ component: 'Form', children: composition.inputs.flatMap((i) => fieldsFor(i, {}, proposal, choice)) }]);
    body.push(previewSection(composition, state));
    const irreversible = irreversibleNotice(composition);
    if (irreversible.length) body.push(irreversible);
    const why = whySection(choice);
    if (why.length) body.push(why);
  }
  // Closing never stops the run. While it runs, the button says the person can go on; once it ends, that they are done.
  const ended = run?.status === 'succeeded' || run?.status === 'failed';
  const footer: ViewNode[] = run
    ? [{ component: 'Button', props: { label: ended ? 'Done' : 'Keep working', variant: 'primary' }, intent: 'cancel' }]
    : [
        { component: 'Button', props: { label: composition.label, variant: 'primary', isDisabled: state.status !== 'ready' || submitting }, intent: 'submit' },
        { component: 'Button', props: { label: 'Cancel', variant: 'link' }, intent: 'cancel' },
      ];
  return {
    pattern: 'start-and-track',
    because: `${composition.label} runs in the background: a Start and track method (platform spec 5.4)`,
    root: {
      component: 'Modal',
      props: { variant: 'small', 'aria-label': title },
      children: [
        modalHeader(title, composition.object.title, minimizable),
        { component: 'ModalBody', children: [dialogBody(body)] },
        { component: 'ModalFooter', children: footer },
      ],
    },
  };
}

/** The message after a run's modal closes: that it started, or how it ended (design system spec 5.1, Start and track, step 6). */
export function runNotice(run: RunView): ViewNode {
  const ended = run.status === 'succeeded' || run.status === 'failed';
  return {
    component: 'Alert',
    props: {
      variant: !ended ? 'info' : run.status === 'succeeded' ? 'success' : 'danger',
      title: ended ? `${run.methodLabel} ${RUN_STATUS_WORDS[run.status]} on ${run.objectIdentifier}` : `${run.methodLabel} started on ${run.objectIdentifier}`,
      isInline: true,
      component: 'p',
    },
    children: [text(ended ? (run.message ?? '') : 'It runs in the background. Notifications will tell you when it ends.')],
  };
}

export type DraftState =
  | { status: 'drafting' }
  | { status: 'ready'; draft: DraftView }
  | { status: 'refused'; reasons: string[] };

const formatTime = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Review a draft (design system spec 5.1): the generated draft, marked as such until a person decides, with the model
 * that wrote it and what it was given; then Accept, Edit, Discard or Back. Takes the place of the view it was opened from.
 */
export function buildDraftView(
  composition: MethodComposition,
  state: DraftState,
  options: { editing?: boolean; editedText?: string; submitting?: boolean; problems?: string[]; minimizable?: boolean } = {},
): ViewSpec {
  const title = `${composition.label} ${composition.object.identifier}`;
  const back: ViewNode = { component: 'Button', props: { label: 'Back', variant: 'link' }, intent: 'cancel' };
  const items: ViewNode[][] = [pageTitle(title, composition.object.title, Boolean(options.minimizable))];

  if (state.status === 'drafting') {
    items.push([
      { component: 'Spinner', props: { size: 'lg', 'aria-valuetext': 'The connected model is writing the draft' } },
      text('The connected model is writing the draft. This can take a minute.'),
    ]);
    items.push([back]);
  } else if (state.status === 'refused') {
    items.push([
      { component: 'Alert', props: { variant: 'danger', title: `${composition.label} cannot be drafted`, isInline: true, component: 'h2' }, children: state.reasons.map((r) => text(r)) },
    ]);
    items.push([back]);
  } else {
    const { draft } = state;
    const { editing = false, submitting = false } = options;
    if (options.problems?.length) {
      items.push([{ component: 'Alert', props: { variant: 'danger', title: 'The gateway refused it', isInline: true, component: 'h2' }, children: options.problems.map((r) => text(r)) }]);
    }
    items.push([
      // Generated content is marked as such until a person accepts it (rule 5).
      { component: 'Label', props: { label: 'Generated draft, not reviewed', status: 'warning' } },
      { component: 'Title', props: { label: 'Draft', headingLevel: 'h2', size: 'lg' } },
      editing
        ? {
            component: 'Form',
            children: [
              {
                component: 'FormGroup',
                props: { label: 'Edit the draft', isRequired: true },
                children: [{ component: 'TextArea', props: { 'aria-label': 'Edit the draft', isRequired: true, autoResize: true }, field: DRAFT_FIELD }],
              },
            ],
          }
        : stack(draft.text.split(/\n\s*\n/).map((paragraph) => [text(paragraph.trim(), 'p')])),
    ]);
    items.push([
      {
        component: 'DescriptionList',
        props: { isCompact: true },
        children: [
          ['Written by', draft.model],
          ['Written', formatTime(draft.generatedAt)],
          ['Drawn from', draft.given.map((g) => g.identifier).join(', ')],
          ['Asked for by', draft.requestedByName],
        ].map(([term, value]) => ({
          component: 'DescriptionListGroup',
          children: [
            { component: 'DescriptionListTerm', props: { label: term } },
            { component: 'DescriptionListDescription', children: [text(value)] },
          ],
        })),
      },
    ]);
    const emptyEdit = editing && !options.editedText?.trim();
    items.push([
      {
        component: 'Flex',
        props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' } },
        children: [
          { component: 'Button', props: { label: editing ? 'Accept edited draft' : 'Accept', variant: 'primary', isDisabled: submitting || emptyEdit }, intent: 'submit' },
          ...(editing ? [] : [{ component: 'Button', props: { label: 'Edit', variant: 'secondary', isDisabled: submitting }, intent: 'edit' } as ViewNode]),
          { component: 'Button', props: { label: 'Discard', variant: 'tertiary', isDisabled: submitting }, intent: 'discard' },
          back,
        ],
      },
    ]);
  }
  return {
    pattern: 'review-a-draft',
    because: `${composition.label} produces a draft: a Review a draft method (platform spec 5.4)`,
    root: stack(items),
  };
}

/** After a draft is discarded (design system spec 5.1, Review a draft, step 5). */
// ---------------------------------------------------------------- Talk it through (design system spec 5.1)

/** A Talk it through page's title: the method and the object, such as "Assess claim · CLM-1". */
export const talkTitle = (composition: MethodComposition) => `${composition.label} · ${composition.object.identifier}`;

/** The quick responses under the latest question; choosing one sends it as the person's answer. */
export const QUICK_RESPONSES = ["I don't know", 'Give me an example'];

export type TalkState =
  | { status: 'starting' }
  /** Three ways in, before anything is asked of the model; documents is whether a PDF may be given. */
  | { status: 'choosing'; documents: boolean }
  | { status: 'refused'; reasons: string[] }
  | { status: 'open'; conversation: ConversationView };

/** The fields of the start (design system spec 5.1, Three ways in) and of an assumption's change. None is a method input. */
export const TALK_FIELDS = { way: 'talkWay', written: 'talkWritten', document: 'talkDocument', change: 'talkChange' } as const;

/** What the chosen way gives the gateway: a text, a PDF, help, or nothing yet. */
export function talkStartChoice(values: Record<string, string>, documents: boolean): { text: string } | { file: { name: string; data: string } } | 'help' | undefined {
  const way = values[TALK_FIELDS.way];
  if (way === 'help') return 'help';
  if (way === 'write') return values[TALK_FIELDS.written]?.trim() ? { text: values[TALK_FIELDS.written] } : undefined;
  if (way === 'upload' && documents) {
    try {
      const file = JSON.parse(values[TALK_FIELDS.document] ?? '') as { name?: string; data?: string };
      return file.name && file.data ? { file: { name: file.name, data: file.data } } : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Three ways in (design system spec 5.1): "How do you want to start?", then a selectable card each, one chosen at a time:
 * Write it out, with a large Text area; Upload a document, with File upload taking a PDF, shown only where the model reads
 * documents; and Help me describe it. Draft it, or Start for help, is disabled until there is what it needs, with a
 * Spinner while the draft runs; a refusal shows as a danger Alert above it.
 */
export function buildTalkStart(
  composition: MethodComposition,
  documents: boolean,
  values: Record<string, string>,
  options: { drafting?: boolean; problems?: string[] } = {},
): ViewSpec {
  const way = values[TALK_FIELDS.way];
  const card = (value: string, title: string, line: string): ViewNode => ({
    component: 'Card',
    props: { isSelectable: true, value, isCompact: true, isFullHeight: true },
    field: TALK_FIELDS.way,
    children: [
      { component: 'CardTitle', props: { label: title, component: 'h3' } },
      { component: 'CardBody', children: [{ component: 'Content', props: { label: line } }] },
    ],
  });
  const cards = [card('write', 'Write it out', 'Paste or type what you have'), ...(documents ? [card('upload', 'Upload a document', 'A PDF of up to 100 pages')] : []), card('help', 'Help me describe it', 'Answer a few questions')];
  const items: ViewNode[][] = [
    [
      { component: 'Title', props: { label: 'How do you want to start?', headingLevel: 'h2', size: 'lg' } },
      // A row of cards, stacking on phones.
      { component: 'Grid', props: { hasGutter: true }, children: cards.map((c) => ({ component: 'GridItem', props: { md: (12 / cards.length) as 4 | 6 }, children: [c] })) },
    ],
  ];
  if (way === 'write')
    items.push([{ component: 'Form', children: [{ component: 'FormGroup', props: { label: 'What you have' }, children: [{ component: 'TextArea', props: { 'aria-label': 'What you have', autoResize: true }, field: TALK_FIELDS.written }] }] }]);
  if (way === 'upload' && documents)
    items.push([{ component: 'Form', children: [{ component: 'FormGroup', props: { label: 'Your document' }, children: [{ component: 'FileUpload', props: { 'aria-label': 'Your document', accept: 'pdf' }, field: TALK_FIELDS.document }] }] }]);
  if (options.problems?.length)
    items.push([{ component: 'Alert', props: { variant: 'danger', title: 'The gateway refused it', isInline: true, component: 'h2' }, children: options.problems.map((r) => text(r)) }]);
  const ready = talkStartChoice(values, documents);
  const actions: ViewNode[] = [
    ...(way ? [{ component: 'Button', props: { label: way === 'help' ? 'Start' : 'Draft it', variant: 'primary', isDisabled: !ready || options.drafting }, intent: 'submit' } as ViewNode] : []),
    ...(options.drafting
      ? [{ component: 'Spinner', props: { size: 'md', 'aria-valuetext': way === 'upload' ? 'Reading your document' : 'Reading what you wrote' } } as ViewNode, text(way === 'upload' ? 'Reading your document' : 'Reading what you wrote')]
      : []),
    { component: 'Button', props: { label: 'Back', variant: 'link', isDisabled: options.drafting }, intent: 'cancel' },
  ];
  items.push([{ component: 'Flex', props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsCenter' } }, children: actions }]);
  return { pattern: 'choose-a-starting-point', because: `${composition.label} opens on three ways in, and nothing is asked of the model until one is chosen (platform spec 5.4)`, root: stack(items) };
}

/**
 * Assumptions first (design system spec 5.1): under "Not in your document", each part nothing the person gave says, with
 * an orange Assumed label and what was assumed, then Accept, Change and Ask for help; once accepted, a green Accepted
 * label. Change opens a one-line field for a sentence.
 */
export function assumptionsSection(proposal: NonNullable<ConversationView['proposal']>, options: { changing?: string; values?: Record<string, string>; busy?: boolean } = {}): ViewNode[][] {
  const assumptions = proposal.assumptions ?? [];
  if (!assumptions.length) return [];
  const { busy = false } = options;
  const group = (a: (typeof assumptions)[number]): ViewNode => ({
    component: 'DescriptionListGroup',
    children: [
      { component: 'DescriptionListTerm', props: { label: a.label } },
      {
        component: 'DescriptionListDescription',
        children: [
          stack([
            [
              {
                component: 'Flex',
                props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' }, flexWrap: { default: 'wrap' } },
                children: [
                  a.accepted ? { component: 'Label', props: { label: 'Accepted', color: 'green', isCompact: true } } : { component: 'Label', props: { label: 'Assumed', color: 'orange', isCompact: true } },
                  text(a.assumed),
                ],
              },
            ],
            ...(a.accepted
              ? []
              : options.changing === a.part
                ? [
                    [
                      { component: 'Form', children: [{ component: 'FormGroup', props: { label: `What ${a.label} should be` }, children: [{ component: 'TextInput', props: { 'aria-label': `What ${a.label} should be` }, field: TALK_FIELDS.change }] }] },
                      {
                        component: 'Flex',
                        props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' } },
                        children: [
                          { component: 'Button', props: { label: 'Change it', variant: 'secondary', size: 'sm', isDisabled: busy || !options.values?.[TALK_FIELDS.change]?.trim() }, settles: { part: a.part, how: 'send' as const } },
                          { component: 'Button', props: { label: 'Cancel', variant: 'link', size: 'sm', isDisabled: busy }, settles: { part: '', how: 'change' as const } },
                        ],
                      },
                    ],
                  ]
                : [
                    [
                      {
                        component: 'Flex',
                        props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' } },
                        children: [
                          { component: 'Button', props: { label: 'Accept', variant: 'secondary', size: 'sm', isDisabled: busy, 'aria-label': `Accept ${a.label}` }, settles: { part: a.part, how: 'accept' as const } },
                          { component: 'Button', props: { label: 'Change', variant: 'link', size: 'sm', isDisabled: busy, 'aria-label': `Change ${a.label}` }, settles: { part: a.part, how: 'change' as const } },
                          { component: 'Button', props: { label: 'Ask for help', variant: 'link', size: 'sm', isDisabled: busy, 'aria-label': `Ask for help with ${a.label}` }, settles: { part: '', how: 'help' as const } },
                        ],
                      },
                    ],
                  ]),
          ]),
        ],
      },
    ],
  });
  return [[{ component: 'Title', props: { label: 'Not in your document', headingLevel: 'h3', size: 'md' } }, { component: 'DescriptionList', props: { isCompact: true }, children: assumptions.map(group) }]];
}

/** The page's heading: its title, the object's title under it, and Minimize when it can be set aside. */
/** Talk it through's Minimize, beside the large modal's close button (design system spec 5.1). */
export function buildTalkMinimize(): ViewSpec {
  return { pattern: 'talk-it-through', because: 'A conversation can be set aside, like any process (design system spec 5.1)', root: minimizeButton };
}

/**
 * What follows the conversation: why it cannot start, or, once the skill has enough, its proposal to review, marked
 * Suggested by AI with the model in a Tooltip, part by part, each with the person's words it came from; then Accept,
 * Discard and Back. While the conversation goes on, only Discard and Back.
 */
export function buildTalkReview(
  composition: MethodComposition,
  state: TalkState,
  options: { submitting?: boolean; problems?: string[]; confirmingDiscard?: boolean; changing?: string; values?: Record<string, string> } = {},
): ViewSpec {
  const back: ViewNode = { component: 'Button', props: { label: 'Back', variant: 'link' }, intent: 'cancel' };
  const { submitting = false } = options;
  const items: ViewNode[][] = [];
  if (state.status === 'choosing' || state.status === 'starting') return { pattern: 'talk-it-through', because: 'The conversation has not started', root: stack([]) };
  if (state.status === 'refused') {
    items.push([{ component: 'Alert', props: { variant: 'danger', title: `${composition.label} cannot be talked through`, isInline: true, component: 'h2' }, children: state.reasons.map((r) => text(r)) }]);
    items.push([back]);
    return { pattern: 'talk-it-through', because: 'The gateway refused to start the conversation', root: stack(items) };
  }
  if (options.problems?.length) {
    items.push([{ component: 'Alert', props: { variant: 'danger', title: 'The gateway refused it', isInline: true, component: 'h2' }, children: options.problems.map((r) => text(r)) }]);
  }
  const proposal = state.status === 'open' && state.conversation.status === 'open' ? state.conversation.proposal : undefined;
  if (proposal) {
    const model = 'model' in proposal.ranBy ? proposal.ranBy.model : proposal.ranBy.procedure;
    items.push([
      {
        component: 'Flex',
        props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' }, flexWrap: { default: 'wrap' } },
        children: [
          { component: 'Title', props: { label: 'Review the proposal', headingLevel: 'h2', size: 'lg' } },
          // Generated content is marked as such until a person accepts it (rule 5).
          { component: 'Tooltip', props: { content: `Suggested by ${model}` }, children: [{ component: 'Label', props: { label: 'Suggested by AI', color: 'purple', isCompact: true } }] },
        ],
      },
      text(proposal.reasoning, 'p'),
    ]);
    // A world description is read part by part in the person's terms; every other value as it is, with its quotes.
    // A draft's sources were kept by the gateway only where it found them, so each is shown (spec 3.3, Each part cites where it came from).
    const said = state.status !== 'open' ? [] : state.conversation.given ? ('kept' as const) : state.conversation.turns.filter((t) => t.speaker === 'person').map((t) => t.text);
    // The assumptions first (design system spec 5.1, Assumptions first).
    items.push(...assumptionsSection(proposal, { changing: options.changing, values: options.values, busy: submitting }));
    // Joins are read part by part too (design system spec 5.1, Talk it through).
    const described = (name: string, value: string): ViewNode[][] | undefined => {
      const input = composition.inputs.find((i) => i.name === name);
      const description = input?.worldDescription ? parseWorldDescription(value) : undefined;
      if (description) return worldDescriptionSections(description, said);
      const joins = input?.joins ? parseJoins(value) : undefined;
      return joins ? joinsSections(joins, said) : undefined;
    };
    const plain = proposal.values.filter((v) => !described(v.name, v.value));
    for (const v of proposal.values) items.push(...(described(v.name, v.value) ?? []));
    if (plain.length)
      items.push([
        {
          component: 'DescriptionList',
          props: { isCompact: false },
          children: plain.map((v) => ({
            component: 'DescriptionListGroup',
            children: [
              { component: 'DescriptionListTerm', props: { label: v.label } },
              {
                component: 'DescriptionListDescription',
                children: [
                  stack([
                    ...v.valueLabel.split(/\n\s*\n/).map((paragraph) => [text(paragraph.trim(), 'p')]),
                    // Each part with the words it came from, as the person said them.
                    ...(v.quotes ?? []).map((q) => [text(`“${q}”`, 'blockquote')]),
                  ]),
                ],
              },
            ],
          })),
        },
      ]);
  }
  const unsettled = Boolean(proposal?.assumptions?.some((a) => !a.accepted));
  const actions: ViewNode[] = options.confirmingDiscard
    ? [
        text('Discard this conversation? What you said stays in the record, and nothing on the object changes.', 'p'),
        { component: 'Button', props: { label: 'Discard', variant: 'danger', isDisabled: submitting }, intent: 'discard' },
        { component: 'Button', props: { label: 'Keep talking', variant: 'link', isDisabled: submitting }, intent: 'edit' },
      ]
    : [
        ...(proposal ? [{ component: 'Button', props: { label: 'Accept', variant: 'primary', isDisabled: submitting || unsettled }, intent: 'submit' } as ViewNode] : []),
        ...(proposal && unsettled ? [text('Accept or change each assumption first', 'small')] : []),
        ...(state.status === 'open' ? [{ component: 'Button', props: { label: 'Discard', variant: 'tertiary', isDisabled: submitting }, intent: 'discard' } as ViewNode] : []),
        back,
      ];
  items.push([{ component: 'Flex', props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsCenter' } }, children: actions }]);
  return { pattern: 'talk-it-through', because: proposal ? 'The skill has enough and proposes the inputs' : 'The conversation goes on', root: stack(items) };
}

/** Said once a conversation is discarded: it is recorded and nothing else changed. */
export function discardedConversationNotice(conversation: ConversationView): ViewNode {
  return {
    component: 'Alert',
    props: { variant: 'info', title: `${conversation.methodLabel} conversation discarded for ${conversation.objectIdentifier}`, isInline: true, component: 'p' },
    children: [text('Nothing on the object changed. The conversation stays in the record.')],
  };
}

export function discardedNotice(draft: DraftView): ViewNode {
  return {
    component: 'Alert',
    props: { variant: 'info', title: `${draft.methodLabel} draft discarded for ${draft.objectIdentifier}`, isInline: true, component: 'p' },
    children: [text('Nothing on the object changed. The discarded draft stays in the record.')],
  };
}

/** Rows of an object for comparison: state, then properties, then outgoing links, each by label. */
function compareRows(view: ObjectView): Map<string, string> {
  const rows = new Map<string, string>();
  for (const [k, v] of Object.entries(view.state).sort(([a], [b]) => a.localeCompare(b))) rows.set(k, v);
  for (const [k, v] of Object.entries(view.properties).sort(([a], [b]) => a.localeCompare(b))) rows.set(k, v);
  // Ends with nothing at the other end add no row, so only what the objects record is compared.
  for (const l of view.links.filter((l) => l.direction === 'out' && l.objects.length)) rows.set(l.label, l.objects.map((o) => o.identifier).join(', '));
  return rows;
}

function compareCard(view: ObjectView, rows: string[], other?: Map<string, string>): ViewNode {
  const own = compareRows(view);
  return {
    component: 'GridItem',
    props: { span: 12, md: 6 },
    children: [
      {
        component: 'Card',
        props: { isFullHeight: true },
        children: [
          {
            component: 'CardHeader',
            children: [text(`${view.identifier} · ${view.typeLabel}`, 'small'), { component: 'CardTitle', props: { label: view.title, component: 'h2' } }],
          },
          {
            component: 'CardBody',
            children: [
              {
                component: 'DescriptionList',
                props: { isCompact: true },
                children: rows.map((row) => {
                  const value = own.get(row) ?? '—';
                  const differs = other !== undefined && (other.get(row) ?? '—') !== value;
                  return {
                    component: 'DescriptionListGroup',
                    children: [
                      { component: 'DescriptionListTerm', props: { label: row } },
                      {
                        component: 'DescriptionListDescription',
                        children: [
                          {
                            component: 'Flex',
                            props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' } },
                            children: [text(value), ...(differs ? [{ component: 'Label', props: { label: 'Different', color: 'orange', isCompact: true } }] : [])],
                          },
                        ],
                      },
                    ],
                  };
                }),
              },
            ],
          },
        ],
      },
    ],
  };
}

/**
 * Compare and decide (design system spec 5.1): the object and the chosen one side by side, differences
 * marked, then the preview and the decision. Takes the place of the view it was opened from.
 */
export function buildCompareView(
  composition: MethodComposition,
  state: PreviewState,
  self: ObjectView,
  other: ObjectView | undefined,
  submitting = false,
  minimizable = false,
): ViewSpec {
  const title = `${composition.label} ${composition.object.identifier}`;
  const pick = composition.inputs.find((i) => i.kind === 'object');
  const items: ViewNode[][] = [
    pageTitle(title, composition.object.title, minimizable),
    [{ component: 'Form', children: composition.inputs.flatMap((i) => fieldsFor(i)) }],
  ];
  if (other) {
    const selfRows = compareRows(self);
    const otherRows = compareRows(other);
    const rows = [...new Set([...selfRows.keys(), ...otherRows.keys()])];
    items.push([{ component: 'Grid', props: { hasGutter: true }, children: [compareCard(self, rows, otherRows), compareCard(other, rows, selfRows)] }]);
  }
  items.push(previewSection(composition, state, `Choose ${pick ? pick.label.toLowerCase() : 'every field'} to compare and see what will change.`));
  const irreversible = irreversibleNotice(composition);
  if (irreversible.length) items.push(irreversible);
  items.push([
    {
      component: 'Flex',
      props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' } },
      children: [
        { component: 'Button', props: { label: composition.label, variant: 'primary', isDisabled: state.status !== 'ready' || submitting }, intent: 'submit' },
        { component: 'Button', props: { label: 'Cancel', variant: 'link' }, intent: 'cancel' },
      ],
    },
  ]);
  return {
    pattern: 'compare-and-decide',
    because: `${composition.label} is a Compare and decide method (platform spec 5.4)`,
    root: stack(items),
  };
}

const normalName = (n: string) => n.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Whether the typed name matches the signer's. The gateway checks again on commit. */
export function nameMatches(composition: MethodComposition, typed: string | undefined): boolean {
  return Boolean(composition.signature && typed && normalName(typed) === normalName(composition.signature.signerName));
}

/**
 * Review and sign (design system spec 5.1): a Wizard in a modal. Review shows the inputs and the preview;
 * Sign shows who signs, what the signature means and when it is recorded, then takes the typed name.
 */
export function buildSignView(composition: MethodComposition, state: PreviewState, values: Record<string, string>, submitting = false, minimizable = false, proposal: ProposalState = { status: 'none' }, choice?: StepChoice): ViewSpec {
  const title = `${composition.label} ${composition.object.identifier}`;
  const signature = composition.signature!;
  const review: ViewNode[][] = [];
  const proposed = proposedSection(proposal, composition.inputs);
  if (proposed) review.push(proposed);
  if (composition.inputs.length) review.push([{ component: 'Form', children: composition.inputs.flatMap((i) => fieldsFor(i, values, proposal, choice)) }]);
  review.push(previewSection(composition, state));
  const why = whySection(choice);
  if (why.length) review.push(why);
  // Where several people sign (platform spec 3.3, The notary practice): who has, with when, and who does after this signer.
  const already = signature.signedAlready ?? [];
  const after = signature.signsAfter ?? [];
  const names = (lines: string[]): ViewNode => ({ component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapNone' } }, children: lines.map((l) => text(l)) });
  const sign: ViewNode[][] = [
    [
      {
        component: 'DescriptionList',
        props: { isCompact: true },
        children: [
          ...(already.length ? [['Signed already', names(already.map((x) => `${x.signerName}, ${signedAt(x.signedAt)}`))] as const] : []),
          ['Signer', signature.signerName],
          ['Meaning of this signature', signature.meaning],
          ...(signature.statement === signature.meaning ? [] : [['You affirm', signature.statement]]),
          ['Date and time', 'Recorded when you sign'],
          ...(after.length ? [['Signs after you', names(after.map((x) => x.roleLabel))] as const] : []),
          ...(signature.practice ? [['Signing practice', `${signature.practice.label}, version ${signature.practice.number}${signature.practice.pinned ? ', pinned' : ''}`]] : []),
        ].map(([term, value]) => ({
          component: 'DescriptionListGroup',
          children: [
            { component: 'DescriptionListTerm', props: { label: term as string } },
            { component: 'DescriptionListDescription', children: [typeof value === 'string' ? text(value) : (value as ViewNode)] },
          ],
        })),
      },
      ...(after.length ? [text('Nothing changes until the last of them has signed.')] : []),
    ],
  ];
  if (signature.development) {
    sign.push([
      {
        component: 'Alert',
        props: { variant: 'warning', title: 'Development signature', isInline: true, component: 'h2' },
        children: [text('This is not a valid electronic signature. Signing for real needs the identity provider, which is not connected yet.')],
      },
    ]);
  }
  const irreversible = irreversibleNotice(composition);
  if (irreversible.length) sign.push(irreversible);
  sign.push([
    {
      component: 'Form',
      children: [
        {
          component: 'FormGroup',
          props: { label: 'Type your full name to sign', isRequired: true },
          children: [{ component: 'TextInput', props: { 'aria-label': 'Type your full name to sign', isRequired: true }, field: SIGNATURE_FIELD }],
        },
      ],
    },
  ]);
  return {
    pattern: 'review-and-sign',
    because: `${composition.label} is a Review and sign method (platform spec 5.4)`,
    root: {
      component: 'Modal',
      props: { variant: 'medium', 'aria-label': title },
      children: [
        // With Minimize, the modal's own header carries the title, Minimize and close; otherwise the wizard's does.
        ...(minimizable ? [modalHeader(title, composition.object.title, true)] : []),
        {
          component: 'Wizard',
          props: { navAriaLabel: `${title} steps` },
          children: [
            ...(minimizable ? [] : [{ component: 'WizardHeader', props: { title, description: composition.object.title, closeButtonAriaLabel: 'Close' } } as ViewNode]),
            { component: 'WizardStep', props: { name: 'Review', id: 'review', footer: { isNextDisabled: state.status !== 'ready' } }, children: [stack(review)] },
            {
              component: 'WizardStep',
              props: {
                name: 'Sign',
                id: 'sign',
                footer: { nextButtonText: composition.label, isNextDisabled: state.status !== 'ready' || !nameMatches(composition, values[SIGNATURE_FIELD]) || submitting },
              },
              children: [stack(sign)],
            },
          ],
        },
      ],
    },
  };
}

/** When a method cannot even be composed, such as when the role may not run it: the reasons, in a modal, with Cancel. */
export function buildRefusedView(reasons: string[]): ViewSpec {
  return {
    pattern: 'confirm',
    because: 'The gateway refused to compose the method',
    root: {
      component: 'Modal',
      props: { variant: 'small', 'aria-label': 'This cannot run' },
      children: [
        { component: 'ModalHeader', props: { title: 'This cannot run' } },
        { component: 'ModalBody', children: [{ component: 'Alert', props: { variant: 'danger', title: 'The gateway refused it', isInline: true, component: 'h2' }, children: reasons.map((r) => text(r)) }] },
        { component: 'ModalFooter', children: [{ component: 'Button', props: { label: 'Close', variant: 'primary' }, intent: 'cancel' }] },
      ],
    },
  };
}

/** Who signed the commit: the one signer, or everyone whose signature a completed signing request holds. */
function signedBy(result: CommitResult): { term: string; value: string }[] {
  if (!result.signature) return [];
  const names = result.completed?.signedBy ?? [result.signature.signerName];
  return [{ term: 'Signed by', value: `${names.join(', ')}${result.signature.development ? ` (development ${names.length > 1 ? 'signatures' : 'signature'}, not valid)` : ''}` }];
}

const signedAt = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The success message after a commit (design system spec 5.1, step 6). */
export function successNotice(composition: MethodComposition, result: CommitResult): ViewNode {
  if (result.run) return runNotice(result.run);
  // The change waits for another signer (platform spec 3.3, The notary practice): information, as nothing has changed yet.
  if (result.awaiting) {
    return {
      component: 'Alert',
      props: { variant: 'info', title: `Signed. ${result.awaiting.identifier} waits for the ${result.awaiting.roleLabel} to sign`, isInline: true, component: 'p' },
      children: [text('Nothing has changed yet. The change is made when the last person signs.'), ...signedBy(result).map((l) => text(`${l.term}: ${l.value}`))],
    };
  }
  // Long text, such as an accepted narrative, is shortened here: the object holds it whole.
  const lines = changeLines(composition, result).map((l) => (l.value.length > 160 ? { ...l, value: `${l.value.slice(0, 157).trimEnd()}…` } : l));
  if (result.fromDraft) {
    lines.push({ term: 'From a generated draft', value: `written by ${result.fromDraft.model}, ${result.fromDraft.edited ? 'edited before it was accepted' : 'accepted as written'}` });
  }
  lines.push(...signedBy(result));
  // Part of the method was refused, and what came after it did not run (platform spec 3.1, Effect): a warning, with why.
  const refused = result.refusals ?? [];
  return {
    component: 'Alert',
    // Above the page's main heading, so its title is a paragraph, not a heading.
    props: {
      variant: refused.length ? 'warning' : 'success',
      title: result.completed
        ? `${result.completed.identifier} signed by everyone, and the change to ${result.completed.objectIdentifier} is made`
        : `${composition.label} done on ${composition.object.identifier}${refused.length ? ', but it stopped short' : ''}`,
      isInline: true,
      component: 'p',
    },
    children: [...refused.map((r) => text(r)), ...lines.map((l) => text(`${l.term}: ${l.value}`))],
  };
}

// ---------------------------------------------------------------- progress in the dock (design system spec 5.1)

/** How far along a process is, in its archetype's terms, for the dock. The same measure for every method of an archetype. */
export function processProgress(
  composition: MethodComposition,
  state: PreviewState,
  values: Record<string, string>,
  extra: { run?: RunView; draft?: DraftState; editing?: boolean; talk?: TalkState } = {},
): Progress {
  const archetype = composition.archetype.label;
  if (archetype === 'Talk it through') {
    const talk = extra.talk;
    if (!talk || talk.status === 'starting') return { fraction: null, words: 'Starting' };
    if (talk.status === 'choosing') return { fraction: null, words: 'Choosing how to start' };
    if (talk.status === 'refused') return { fraction: 0, words: 'Cannot be talked through', status: 'danger' };
    if (talk.conversation.proposal) {
      const open = (talk.conversation.proposal.assumptions ?? []).filter((a) => !a.accepted).length;
      return open ? { fraction: null, words: `${open} ${open === 1 ? 'assumption' : 'assumptions'} to settle` } : { fraction: 1, words: 'Proposal ready' };
    }
    const n = talk.conversation.questionsAnswered;
    // How far along it is, in the archetype's terms: questions answered (design system spec 5.1).
    return { fraction: null, words: `${n} ${n === 1 ? 'question' : 'questions'} answered` };
  }
  if (archetype === 'Review a draft') {
    const draft = extra.draft;
    if (!draft || draft.status === 'drafting') return { fraction: null, words: 'Drafting' };
    if (draft.status === 'refused') return { fraction: 0, words: 'Cannot be drafted', status: 'danger' };
    return { fraction: 1, words: extra.editing ? 'Editing' : 'Draft ready' };
  }
  if (archetype === 'Start and track' && extra.run) {
    const run = extra.run;
    if (run.status === 'succeeded') return { fraction: 1, words: 'Finished', status: 'success' };
    if (run.status === 'failed') return { fraction: 1, words: 'Failed', status: 'danger' };
    if (run.status === 'queued') return { fraction: 0, words: 'Waiting to start' };
    const percent = Math.round((run.progress ?? 0) * 100);
    return { fraction: run.progress ?? 0, words: `Running, ${percent}%` };
  }
  if (state.status === 'refused') return { fraction: 0, words: 'Cannot run', status: 'danger' };
  const ready = state.status === 'ready';
  const readyWords: Record<string, string> = { Confirm: 'Ready to confirm', 'Review and sign': 'Ready to sign', 'Start and track': 'Ready to start' };
  if (ready) return { fraction: 1, words: readyWords[archetype] ?? 'Ready to commit' };
  const needed = composition.inputs.length;
  if (!needed) return { fraction: 0, words: 'Checking' };
  const given = composition.inputs.filter((i) => values[i.name]?.trim()).length;
  return { fraction: given / (needed + 1), words: `${given} of ${needed} ${needed === 1 ? 'field' : 'fields'}` };
}

/** Minimize (design system spec 5.1): a minus icon with a tooltip, left of the close button, or at the right of a page's title. */
export const minimizeButton: ViewNode = {
  component: 'Tooltip',
  props: { content: 'Minimize' },
  children: [{ component: 'Button', props: { variant: 'plain', icon: 'minus', 'aria-label': 'Minimize' }, intent: 'minimize' }],
};

/** How large a form is, and so what its button does; none below lg, where it already takes nearly the whole screen. */
export type FormSize = 'full' | 'standard';

/**
 * A form's actions beside its close button (design system spec 5.1, Taking the whole screen): Expand or Restore, then
 * Minimize. Neither runs while it is being saved.
 */
export const formActions = (size: FormSize | undefined, saving = false): ViewNode[] => {
  const label = size === 'full' ? 'Restore' : 'Expand';
  return [
    ...(size ? [{ component: 'Tooltip', props: { content: label }, children: [{ component: 'Button', props: { variant: 'plain', icon: size === 'full' ? 'compress' : 'expand', 'aria-label': label }, intent: 'expand' }] } as ViewNode] : []),
    saving ? { ...minimizeButton, children: [{ ...minimizeButton.children![0], props: { ...minimizeButton.children![0].props, isDisabled: true } }] } : minimizeButton,
  ];
};

/** A modal's header: the process's title and its object's type, and Minimize beside the close button when it can be set aside. */
function modalHeader(title: string, description: string, minimizable: boolean): ViewNode {
  return { component: 'ModalHeader', props: { title, description }, ...(minimizable ? { children: [minimizeButton] } : {}) };
}

/** A page pattern's title row: the title and its object's type, and Minimize at the right when it can be set aside. */
function pageTitle(title: string, description: string, minimizable: boolean): ViewNode[] {
  const heading: ViewNode[] = [{ component: 'Title', props: { label: title, headingLevel: 'h1' } }, text(description, 'small')];
  if (!minimizable) return heading;
  return [
    {
      component: 'Flex',
      props: { justifyContent: { default: 'justifyContentSpaceBetween' }, alignItems: { default: 'alignItemsFlexStart' }, flexWrap: { default: 'nowrap' } },
      children: [{ component: 'FlexItem', children: heading }, { component: 'FlexItem', children: [minimizeButton] }],
    },
  ];
}
