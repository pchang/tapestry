import type { ViewNode, ViewSpec } from '@pablo/pack-patternfly/catalog';
import type { CommitResult, FormField, ObjectForm, StartingPointView, WholePart, WholeStart } from '../data/client';
import { leftOutWith } from '@pablo/core/gateway/whole';
import type { ComposedInput } from '@pablo/core/gateway/gateway';
import { DOCUMENT_FIELD, type FormWork, type Progress, type StartState } from '../processes/processes';
import { fieldFor, formActions, type FormSize } from './composeView';
import { dialogBody, group } from './layout';
import { inText } from './words';
import { NS } from '@pablo/core/ontology/ontology';
import { CORNER_RADII, DENSITIES, LookError, stylesheetOf, SURFACES_CHOICES, TYPEFACES, type Look } from '@pablo/core/design/look';

/**
 * Creating and editing an object (platform spec 5.3, Creating and editing objects; design system spec 5.1): Fill in, as
 * a medium modal. The required fields first, then the optional ones under Optional, then what will be created or change.
 * A form that sets a look is a large modal, with a sample of the look beside its fields (A variation's form).
 */

export type FormPreview = { status: 'incomplete' } | { status: 'checking' } | { status: 'ready'; preview: Omit<CommitResult, 'commit'> } | { status: 'refused'; reasons: string[] };

const text = (label: string, component?: 'p' | 'small'): ViewNode => ({ component: 'Content', props: component ? { label, component } : { label } });

/** A form field as a method input, so it draws the same field: a number, a date, a choice, an object or text. */
const asInput = (f: FormField): ComposedInput => ({
  name: f.name,
  label: f.label,
  kind: f.kind === 'date' ? 'date' : f.kind,
  ...(f.choices ? { choices: f.choices } : {}),
  ...(f.many ? { many: true } : {}),
  ...(f.required ? {} : { optional: true }),
});

/** True when every required field has a value. */
export const isFormComplete = (form: ObjectForm, values: Record<string, string>) => form.fields.every((f) => !f.required || values[f.name]?.trim());

/** The form's starting values: an edited object's current ones. */
export const formValues = (form: ObjectForm): Record<string, string> => Object.fromEntries(form.fields.filter((f) => f.value).map((f) => [f.name, f.value!]));

function previewLines(form: ObjectForm, state: FormPreview): ViewNode[] {
  const heading: ViewNode = { component: 'Title', props: { label: form.mode === 'create' ? 'What will be created' : 'What will change', headingLevel: 'h2', size: 'md' } };
  if (state.status === 'incomplete') return [heading, text('Fill in every required field to see it.', 'small')];
  if (state.status === 'checking') return [heading, { component: 'Spinner', props: { size: 'md', 'aria-valuetext': 'Checking' } }];
  if (state.status === 'refused') {
    return [heading, { component: 'Alert', props: { variant: 'danger', title: 'This would be refused', isInline: true, component: 'h3' }, children: state.reasons.map((r) => text(r)) }];
  }
  const created = new Set(state.preview.created);
  const lines = state.preview.changes
    .filter((c) => c.propertyLabel !== 'type' && c.propertyLabel !== 'identifier')
    .map((c) => ({
      // The object's own changes read by property; a change to another object, such as a parent, names it.
      term: created.has(c.subject) || c.subject === form.object?.iri ? c.propertyLabel[0].toUpperCase() + c.propertyLabel.slice(1) : `${c.subjectLabel} ${c.propertyLabel}`,
      value: c.oldLabel && c.newLabel ? `${c.oldLabel} → ${c.newLabel}` : c.newLabel ?? `${c.oldLabel} removed`,
    }));
  return [
    heading,
    {
      component: 'DescriptionList',
      props: { isCompact: true, isHorizontal: true, termWidth: '16ch' },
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

const fullScreen = (size: FormSize | undefined) => (size === 'full' ? { isFullScreen: true } : {});

/** Full screen, a form uses the width: its fields at the left, and what they make at the right (design system spec 5.1). */
const beside = (left: ViewNode[][], right: ViewNode[][]): ViewNode[] => [
  {
    component: 'Grid',
    props: { hasGutter: true },
    children: [left, right].map((side) => ({ component: 'GridItem', props: { span: 12, lg: 6 }, children: [dialogBody(side)] })),
  },
];

/** What a form's process is called (design system spec 5.1): New and the type, or Edit and the object, with the name given so far. */
export function formTitle(form: ObjectForm, values: Record<string, string>): string {
  const name = form.mode === 'create' && form.titledBy ? values[form.titledBy]?.trim() : undefined;
  return `${form.mode === 'create' ? `New ${form.typeLabel}` : `Edit ${form.object!.identifier}`}${name ? `: ${name}` : ''}`;
}

/** How far along a form is, for the dock (design system spec 5.1, Setting a process aside). */
export function formProgress(form: ObjectForm, work: Pick<FormWork, 'start' | 'starting' | 'begun'>, values: Record<string, string>, state: FormPreview): Progress {
  if (form.startingPoints?.length && !work.begun) {
    if (work.starting.status === 'opening') return { fraction: null, words: chosenStart(form, work.start)?.begins === BEGIN_FROM_DOCUMENT ? 'Reading your document' : 'Opening the template' };
    if (work.starting.status === 'refused') return { fraction: 0, words: 'Could not be started', status: 'danger' };
    return { fraction: 0, words: 'Choosing how to start' };
  }
  if (state.status === 'refused') return { fraction: 0, words: 'Cannot be saved', status: 'danger' };
  if (state.status === 'ready') return { fraction: 1, words: 'Ready to save' };
  const required = form.fields.filter((f) => f.required);
  if (!required.length) return { fraction: 0, words: 'Checking' };
  const given = required.filter((f) => values[f.name]?.trim()).length;
  return { fraction: given / (required.length + 1), words: `${given} of ${required.length} required ${required.length === 1 ? 'field' : 'fields'}` };
}

/** The beginnings the platform runs (platform spec 3.3, Starting points). */
export const BEGIN_WITH_FORM = `${NS.p}BeginWithForm`;
export const BEGIN_FROM_TEMPLATE = `${NS.p}BeginFromTemplate`;
export const BEGIN_FROM_DOCUMENT = `${NS.p}BeginFromDocument`;

/** The fields of the choice. None is ever one of the form's values. */
export const START_FIELDS = { way: 'startingPoint', option: 'startingOption', template: 'startingTemplate', document: DOCUMENT_FIELD, blank: 'startingBlank' } as const;
/** A blank's field, by its name alone, so what was typed stays when another template with the same blank is chosen. */
export const blankField = (name: string) => `${START_FIELDS.blank}${name.replace(/[^A-Za-z0-9]/g, '')}`;

/** The one chosen, or the only one there is to choose. */
const pick = <T extends { available: boolean }>(of: T[], chosen: (one: T) => boolean): T | undefined => {
  const available = of.filter((o) => o.available);
  return available.find(chosen) ?? (available.length === 1 ? available[0] : undefined);
};

const chosenWay = (form: ObjectForm, values: Record<string, string>) => pick(form.startingPoints ?? [], (s) => s.startingPoint === values[START_FIELDS.way]);

/** The starting point chosen to begin with: the one the person chose, or the only one the platform can run, down to its option. */
export function chosenStart(form: ObjectForm, values: Record<string, string>): StartingPointView | undefined {
  const way = chosenWay(form, values);
  return way?.options ? pick(way.options, (o) => o.startingPoint === values[START_FIELDS.option]) : way;
}

const chosenTemplate = (start: StartingPointView | undefined, values: Record<string, string>) => {
  const templates = start?.templates ?? [];
  return templates.find((t) => t.template === values[START_FIELDS.template]) ?? (templates.length === 1 ? templates[0] : undefined);
};

/** The choice's fields as shown: what the person chose, and what stands chosen because it is the only one. */
export function startValues(form: ObjectForm, values: Record<string, string>): Record<string, string> {
  const start = chosenStart(form, values);
  return {
    ...values,
    [START_FIELDS.way]: chosenWay(form, values)?.startingPoint ?? '',
    [START_FIELDS.option]: start?.startingPoint ?? '',
    [START_FIELDS.template]: chosenTemplate(start, values)?.template ?? '',
  };
}

/** What the choice gives the gateway: a template with its blanks, a document, the empty form, or nothing while something is missing. */
export function startChoice(form: ObjectForm, values: Record<string, string>): { template: string; blanks: Record<string, string> } | { file: { name: string; data: string } } | 'form' | undefined {
  const start = chosenStart(form, values);
  if (start?.begins === BEGIN_WITH_FORM) return 'form';
  if (start?.begins === BEGIN_FROM_TEMPLATE) {
    const template = chosenTemplate(start, values);
    if (!template) return undefined;
    const blanks = Object.fromEntries(template.blanks.map((b) => [b.name, values[blankField(b.name)]?.trim() ?? '']));
    return Object.values(blanks).every(Boolean) ? { template: template.template, blanks } : undefined;
  }
  if (start?.begins === BEGIN_FROM_DOCUMENT) {
    try {
      const file = JSON.parse(values[START_FIELDS.document] ?? '') as { name?: string; data?: string };
      return file.name && file.data ? { file: { name: file.name, data: file.data } } : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Cards side by side from md, two or three to a row, stacked on a phone. */
const cardRow = (cards: ViewNode[]): ViewNode => ({
  component: 'Grid',
  props: { hasGutter: true },
  children: cards.map((card) => ({ component: 'GridItem', props: { span: 12, md: cards.length % 3 === 0 ? 4 : 6 }, children: [card] })),
});

const choiceCard = (field: string, value: string, label: string, body: ViewNode[], level: 'h3' | 'h4'): ViewNode => ({
  component: 'Card',
  props: { isSelectable: true, value, isCompact: true, isFullHeight: true },
  field,
  children: [
    { component: 'CardTitle', props: { label, component: level } },
    { component: 'CardBody', children: [body.length === 1 ? body[0] : group(body)] },
  ],
});

const small = (label: string): ViewNode => ({ component: 'Content', props: { label, component: 'small', isSubtle: true } });

/** A way to begin: a card to choose, or, when it cannot run, a plain card that says so and why. */
const wayCard = (field: string, level: 'h3' | 'h4') => (p: StartingPointView): ViewNode =>
  p.available
    ? choiceCard(field, p.startingPoint, p.label, [text(p.description)], level)
    : {
        component: 'Card',
        props: { isCompact: true, isFullHeight: true },
        children: [
          {
            component: 'CardHeader',
            children: [
              {
                component: 'Flex',
                props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' }, flexWrap: { default: 'wrap' } },
                children: [{ component: 'CardTitle', props: { label: p.label, component: level } }, { component: 'Label', props: { label: 'Not available', isCompact: true } }],
              },
            ],
          },
          { component: 'CardBody', children: [group([text(p.description), small(p.notYet ?? '')])] },
        ],
      };

/**
 * Starting points (design system spec 5.1; platform spec 3.3): New opens first on the ways a skill names to begin, a card
 * each, those that cannot run shown as Not available with why. What the chosen way needs appears beneath: its options, the
 * approved templates and their blanks, or the document to upload. Continue opens what it begins.
 */
export function buildStartingPointView(form: ObjectForm, values: Record<string, string>, state: StartState = { status: 'choosing' }, size?: FormSize): ViewSpec {
  const title = `New ${form.typeLabel}`;
  const points = form.startingPoints ?? [];
  const way = chosenWay(form, values);
  const start = chosenStart(form, values);
  const template = chosenTemplate(start, values);
  const heading = (label: string): ViewNode => ({ component: 'Title', props: { label, headingLevel: 'h2', size: 'md' } });
  const body: ViewNode[][] = [];
  if (state.status === 'refused') body.push([{ component: 'Alert', props: { variant: 'danger', title: 'It could not be started', isInline: true, component: 'h2' }, children: state.reasons.map((r) => text(r)) }]);
  body.push([heading('How do you want to start?'), cardRow(points.map(wayCard(START_FIELDS.way, 'h3')))]);
  if (way?.options) body.push([heading(way.label), cardRow(way.options.map(wayCard(START_FIELDS.option, 'h3')))]);
  if (start?.templates) {
    body.push([
      heading('Which template?'),
      cardRow(start.templates.map((t) => choiceCard(START_FIELDS.template, t.template, t.label, [text(t.description), small([`Version ${t.version}`, t.brings.map((b) => `${b.count} ${inText(b.label)}`).join(', ')].filter(Boolean).join(' · '))], 'h3'))),
    ]);
  }
  if (template?.blanks.length) {
    body.push([
      heading('What is it for?'),
      { component: 'Form', children: template.blanks.map((b) => fieldFor({ name: blankField(b.name), label: b.label, kind: 'line' }, values)) },
    ]);
  }
  if (start?.begins === BEGIN_FROM_DOCUMENT) {
    body.push([{ component: 'Form', children: [{ component: 'FormGroup', props: { label: 'Your document', isRequired: true }, children: [{ component: 'FileUpload', props: { 'aria-label': 'Your document', accept: 'pdf', isRequired: true }, field: START_FIELDS.document }] }] }]);
  }
  const opening = state.status === 'opening';
  if (opening) {
    const reading = start?.begins === BEGIN_FROM_DOCUMENT;
    body.push([{ component: 'Spinner', props: { size: 'md', 'aria-valuetext': reading ? 'Reading your document' : 'Opening the template' } }, text(reading ? 'Reading your document. It can take a few minutes.' : 'Opening the template')]);
  }
  return {
    pattern: 'choose-a-starting-point',
    because: `${points[0]?.skillLabel ?? 'A skill'} names the ways to begin a new ${inText(form.typeLabel)} (platform spec 3.3, Starting points)`,
    root: {
      component: 'Modal',
      props: { variant: 'medium', 'aria-label': title, ...fullScreen(size) },
      children: [
        { component: 'ModalHeader', props: { title, description: form.parent ? `In ${form.parent.identifier} · ${form.parent.title}` : `A new ${inText(form.typeLabel)}` }, children: formActions(size) },
        { component: 'ModalBody', children: [dialogBody(body)] },
        {
          component: 'ModalFooter',
          children: [
            { component: 'Button', props: { label: 'Continue', variant: 'primary', isDisabled: opening || !startChoice(form, values) }, intent: 'submit' },
            { component: 'Button', props: { label: 'Cancel', variant: 'link' }, intent: 'cancel' },
          ],
        },
      ],
    },
  };
}

// ------------------------------------------------------------------ completing a whole (design system spec 5.1)

/** The field that holds the parts kept, by key, separated by spaces. Never one of the form's values. */
export const KEPT_PARTS = 'keptParts';
/** Whether a type's parts are shown: "open" or not, by the type's place in the list. */
export const PARTS_OPEN = 'partsOpen';

const keysOf = (value: string | undefined) => (value ?? '').split(' ').filter(Boolean);

/** Clearing a part leaves out what it contains; checking one brings back what it contains and what it is within. */
export function keepParts(parts: WholePart[], before: string, now: string): string {
  const [was, is] = [new Set(keysOf(before)), new Set(keysOf(now))];
  const cleared = leftOutWith(parts, [...was].filter((k) => !is.has(k)));
  const added = [...is].filter((k) => !was.has(k));
  const back = leftOutWith(parts, added);
  for (let k: string | undefined = parts.find((p) => p.key === added[0])?.within; k; k = parts.find((p) => p.key === k)?.within) back.add(k);
  return parts.filter((p) => (is.has(p.key) || back.has(p.key)) && !cleared.has(p.key)).map((p) => p.key).join(' ');
}

export const leftOutOf = (parts: WholePart[], kept: string) => parts.filter((p) => !keysOf(kept).includes(p.key)).map((p) => p.key);

function partSections(whole: WholeStart, values: Record<string, string>): ViewNode[] {
  const kept = new Set(keysOf(values[KEPT_PARTS]));
  const types = [...new Set(whole.parts.map((p) => p.type))].map((type) => whole.parts.filter((p) => p.type === type));
  return types.map((of, i): ViewNode => {
    const stays = of.filter((p) => kept.has(p.key)).length;
    const label = `${of.length === 1 ? of[0].typeLabel : of[0].pluralLabel} (${stays === of.length ? of.length : `${stays} of ${of.length}`})`;
    return {
      component: 'ExpandableSection',
      props: { toggleTextCollapsed: label, toggleTextExpanded: label },
      field: `${PARTS_OPEN}${i}`,
      children: [
        group(
          of.map((p): ViewNode => {
            const description = [...p.details.map((d) => `${d.label}: ${d.value}`), ...(p.page ? [`Page ${p.page}`] : [])].join(' · ');
            return { component: 'Checkbox', props: { label: p.title, value: p.key, ...(description ? { description } : {}) }, field: KEPT_PARTS };
          }),
        ),
      ],
    };
  });
}

/**
 * Completing a whole (design system spec 5.1; platform spec 3.3, A whole): the place of the authoring tool the starting
 * point names, the object's own fields, and every part it brings, each of which can be left out. Save makes one commit.
 */
export function buildWholeView(form: ObjectForm, start: StartingPointView, whole: WholeStart | undefined, state: FormPreview, submitting: boolean, values: Record<string, string>, size?: FormSize): ViewSpec {
  const title = `New ${form.typeLabel}`;
  const type = inText(form.typeLabel);
  const heading = (label: string): ViewNode => ({ component: 'Title', props: { label, headingLevel: 'h2', size: 'md' } });
  const list = (items: string[]) => items.map((t) => text(t));
  const body: ViewNode[][] = [];
  if (state.status === 'refused') body.push([{ component: 'Alert', props: { variant: 'danger', title: 'This would be refused', isInline: true, component: 'h2' }, children: list(state.reasons) }]);
  if (start.tool) {
    body.push([
      {
        component: 'Alert',
        props: { variant: 'info', title: `${start.tool.label} is not connected yet`, isInline: true, component: 'h2' },
        children: [text(`${start.tool.description} Once connected, it would open here. For now, complete the ${type} below.`)],
      },
    ]);
  }
  if (whole?.model) {
    body.push([
      {
        component: 'Flex',
        props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' } },
        children: [
          { component: 'Tooltip', props: { content: `Read by ${whole.model}` }, children: [{ component: 'Label', props: { label: 'Read by AI', color: 'purple', isCompact: true } }] },
          text('Check it against your document before you save.'),
        ],
      },
      ...(whole.leftOut?.length
        ? [{ component: 'Alert', props: { variant: 'warning', title: `${whole.leftOut.length} left out in reading`, isInline: true, component: 'h2' }, children: list(whole.leftOut.map((l) => `${l.label}: ${l.problems.join('; ')}`)) } as ViewNode]
        : []),
    ]);
  }
  const required = form.fields.filter((f) => f.required);
  const optional = form.fields.filter((f) => !f.required);
  const fields: ViewNode[][] = [];
  const makes: ViewNode[][] = [];
  if (required.length) fields.push([{ component: 'Form', children: required.map((f) => fieldFor(asInput(f), values)) }]);
  if (optional.length) fields.push([heading('Optional'), { component: 'Form', children: optional.map((f) => fieldFor(asInput(f), values)) }]);
  if (!whole) makes.push([heading('Parts'), text(`It starts with no parts. Add them from its page once it is saved.`)]);
  else if (whole.parts.length) {
    const stays = keysOf(values[KEPT_PARTS]).length;
    makes.push([
      heading(`${stays} ${stays === 1 ? 'part' : 'parts'}`),
      small('Clear any you do not want. What it contains is left out with it.'),
      ...partSections(whole, values),
      ...(whole.unseen ? [small(`It also brings ${whole.unseen} ${whole.unseen === 1 ? 'part' : 'parts'} your role cannot see.`)] : []),
    ]);
  }
  if (state.status === 'incomplete') fields.push([small('Fill in every required field to save it.')]);
  if (size === 'full' && makes.length) body.push(beside(fields, makes));
  else body.push(...fields, ...makes);
  return {
    pattern: 'complete-a-whole',
    because: `${start.skillLabel} begins a new ${type} this way, for the person to complete (platform spec 3.3, Starting points)`,
    root: {
      component: 'Modal',
      props: { variant: 'large', 'aria-label': title, ...fullScreen(size) },
      children: [
        { component: 'ModalHeader', props: { title, description: whole ? `From ${whole.label}` : 'From scratch' }, children: formActions(size, submitting) },
        { component: 'ModalBody', children: [dialogBody(body)] },
        {
          component: 'ModalFooter',
          children: [
            { component: 'Button', props: { label: 'Save', variant: 'primary', isDisabled: state.status !== 'ready' || submitting }, intent: 'submit' },
            { component: 'Button', props: { label: 'Back', variant: 'secondary', isDisabled: submitting }, intent: 'back' },
            { component: 'Button', props: { label: 'Cancel', variant: 'link' }, intent: 'cancel' },
          ],
        },
      ],
    },
  };
}

/** A look's property, by its platform term (platform spec 3.1, Looks). */
const lookProperty = (name: keyof Look) => `${NS.p}${name}`;

/** True when the form sets a look: it has a brand color (platform spec 3.1, Looks). */
export const setsLook = (form: ObjectForm) => form.fields.some((f) => f.property === lookProperty('brandColor'));

/**
 * The look the form's values describe so far, for its sample (design system spec 5.1, A variation's form). A choice not yet
 * made shows as the platform's own look has it, and a product name not yet given as "Product name"; the values themselves
 * are not changed.
 */
export function lookOfValues(form: ObjectForm, values: Record<string, string>): Look {
  const value = (name: keyof Look) => {
    const field = form.fields.find((f) => f.property === lookProperty(name));
    return field ? values[field.name]?.trim() || undefined : undefined;
  };
  // A choice is a concept such as p:Density-roomy; the look names it by what follows the dash.
  const choice = <T extends string>(name: keyof Look, choices: readonly T[], platform: T): T => {
    const iri = value(name);
    const key = iri?.slice(iri.lastIndexOf('-') + 1) as T | undefined;
    return key && choices.includes(key) ? key : platform;
  };
  return {
    productName: value('productName') ?? 'Product name',
    ...(value('logo') ? { logo: value('logo') } : {}),
    brandColor: value('brandColor') ?? '',
    // The platform's own look: Inter, PatternFly's corners, default density, translucent surfaces (design system spec 1).
    typeface: choice('typeface', TYPEFACES, 'inter'),
    cornerRadius: choice('cornerRadius', CORNER_RADII, 'patternfly'),
    density: choice('density', DENSITIES, 'default'),
    surfaces: choice('surfaces', SURFACES_CHOICES, 'translucent'),
  };
}

/** The stylesheet of the look the values describe, or undefined while they cannot make one, such as a color that fails. */
export function lookStylesheetOf(form: ObjectForm, values: Record<string, string>): string | undefined {
  try {
    return stylesheetOf(lookOfValues(form, values));
  } catch (e) {
    if (e instanceof LookError) return undefined;
    throw e;
  }
}

/**
 * A sample of the look in one mode (design system spec 5.1, A variation's form): the product name as a heading, a card with
 * a status, a link and the two buttons of a form, drawn in a frame of its own in the look (view spec `framesLook`).
 */
function lookSample(look: Look, mode: 'light' | 'dark'): ViewNode {
  return {
    ...group(
      [
        { component: 'Title', props: { label: look.productName, headingLevel: 'h3', size: 'lg' } },
        {
          component: 'Card',
          children: [
            { component: 'CardTitle', props: { label: 'A sample object', component: 'h4' } },
            {
              component: 'CardBody',
              children: [
                group([
                  { component: 'Flex', children: [{ component: 'Label', props: { label: 'In progress', status: 'info', isCompact: true } }] },
                  { component: 'Content', props: { label: 'Cards, text and links as they will look.' } },
                  { component: 'Button', props: { label: 'A link', variant: 'link', isInline: true } },
                ]),
              ],
            },
          ],
        },
        {
          component: 'Flex',
          props: { gap: { default: 'gapSm' } },
          children: [
            { component: 'Button', props: { label: 'Save', variant: 'primary' } },
            { component: 'Button', props: { label: 'Cancel', variant: 'secondary' } },
          ],
        },
      ],
      'gapMd',
    ),
    framesLook: mode,
  };
}

export function buildFormView(form: ObjectForm, state: FormPreview, submitting = false, values: Record<string, string> = {}, size?: FormSize): ViewSpec {
  const title = form.mode === 'create' ? `New ${form.typeLabel}` : `Edit ${form.object!.identifier}`;
  const description = form.mode === 'edit' ? form.object!.title : form.parent ? `In ${form.parent.identifier} · ${form.parent.title}` : `A new ${inText(form.typeLabel)}`;
  const required = form.fields.filter((f) => f.required);
  const optional = form.fields.filter((f) => !f.required);
  const fields: ViewNode[][] = [];
  if (required.length) fields.push([{ component: 'Form', children: required.map((f) => fieldFor(asInput(f), values)) }]);
  if (optional.length) fields.push([{ component: 'Title', props: { label: 'Optional', headingLevel: 'h2', size: 'md' } }, { component: 'Form', children: optional.map((f) => fieldFor(asInput(f), values)) }]);
  const preview = [previewLines(form, state)];
  // A look is chosen beside a sample of it, in light and dark mode: beside the fields, or under them on a phone.
  const look = setsLook(form) ? lookOfValues(form, values) : undefined;
  const body: ViewNode[][] = look
    ? [
        [
          {
            component: 'Grid',
            props: { hasGutter: true },
            children: [
              { component: 'GridItem', props: { span: 12, md: 6 }, children: [dialogBody([...fields, ...preview])] },
              {
                component: 'GridItem',
                props: { span: 12, md: 6 },
                children: [group([{ component: 'Title', props: { label: 'How it looks', headingLevel: 'h2', size: 'md' } }, lookSample(look, 'light'), lookSample(look, 'dark')])],
              },
            ],
          },
        ],
      ]
    : size === 'full' && fields.length
      ? [beside(fields, preview)]
      : [...fields, ...preview];
  return {
    pattern: 'fill-in',
    because: `${form.mode === 'create' ? 'Create' : 'Edit'} is a platform method every type has, drawn from the ${form.typeLabel} type's fields (platform spec 5.3)`,
    root: {
      component: 'Modal',
      props: { variant: look ? 'large' : 'medium', 'aria-label': title, ...fullScreen(size) },
      children: [
        { component: 'ModalHeader', props: { title, description }, children: formActions(size, submitting) },
        { component: 'ModalBody', children: [dialogBody(body)] },
        {
          component: 'ModalFooter',
          children: [
            { component: 'Button', props: { label: form.mode === 'create' ? 'Create' : 'Save', variant: 'primary', isDisabled: state.status !== 'ready' || submitting }, intent: 'submit' },
            { component: 'Button', props: { label: 'Cancel', variant: 'link' }, intent: 'cancel' },
          ],
        },
      ],
    },
  };
}

/** The outcome, as a notice. */
export function formNotice(form: ObjectForm, result: CommitResult, parts = 0): ViewNode {
  const created = result.created[0];
  const identifier = created ? result.changes.find((c) => c.subject === created)?.subjectLabel ?? created : form.object!.identifier;
  return {
    component: 'Alert',
    props: { variant: 'success', title: form.mode === 'create' ? `Created ${identifier}, a new ${inText(form.typeLabel)}${parts ? `, with ${parts} ${parts === 1 ? 'part' : 'parts'}` : ''}` : `Saved ${identifier}`, isInline: true, component: 'p' },
  };
}
