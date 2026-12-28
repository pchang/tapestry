import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { NS } from '@pablo/core/ontology/ontology';
import type { BriefingFigure, BriefingFigures, BriefingPart, BriefingStep, BriefingView, ObjectSummary } from '../data/client';
import { HEALTH, rampStep } from './homeView';
import { group } from './layout';
import { flexOf, formatDate, quietId, stateLabels, text } from './orientView';
import { counted, inText } from './words';

/** The act an owner changes an overview by (platform spec 3.3, Briefings, Asking for one). */
export const PROPOSE_OVERVIEW = `${NS.p}ProposeOverview`;

/**
 * The briefing that opens an object's overview (design system spec 4.4, The briefing): five tiers from general to
 * specific, drawn the same way for every type and role. A figure's display follows from what it shows (5.1, Figures).
 */

/** The panel field's value that opens a figure's objects in the overview's place, or one of its parts. */
const FIGURE = 'figure:';
export const figureTab = (key: string, part?: string) => `${FIGURE}${key}${part === undefined ? '' : `/${part}`}`;
export const figureOf = (tab?: string): { key: string; part?: string } | undefined => {
  if (!tab?.startsWith(FIGURE)) return undefined;
  const [key, part] = tab.slice(FIGURE.length).split('/');
  return { key, ...(part === undefined ? {} : { part }) };
};

type Opens = (key: string, part?: string) => { fills: { field: string; value: string } };

/** The most parts of a spread shown before "more" (design system spec 5.1, Figures). */
const MOST_PARTS = 6;

const title = (label: string): ViewNode => ({ component: 'Title', props: { label, headingLevel: 'h3', size: 'md' } });
const link = (label: string, how: ReturnType<Opens>, chartColor?: string): ViewNode => ({ component: 'Button', props: { label, variant: 'link', isInline: true, ...(chartColor ? { chartColor } : {}) }, ...how });
const more = (children: ViewNode[], [one, many]: [string, string], count: number): ViewNode => ({
  component: 'ExpandableSection',
  props: { toggleTextCollapsed: `Show ${count} more ${count === 1 ? one : many}`, toggleTextExpanded: `Hide ${count} more ${count === 1 ? one : many}` },
  children,
});
/** The rest of a whole not yet reached: quiet in light and dark, so it is never mistaken for what is filled. */
const REST = 'var(--pf-t--global--border--color--default)';
const fill = (step: number) => `var(--pf-t--chart--color--green--${step})`;

/** One thin bar, drawn from zero to the scale's end, its segments apart by a sliver of the surface. */
function bar(name: string, said: string, segments: { label: string; count: number; color: string }[], scale: number): ViewNode {
  return {
    component: 'Chart',
    props: { ariaTitle: name, ariaDesc: said, height: 16, horizontal: true, showAxis: false, padding: { top: 0, bottom: 0, left: 0, right: 0 }, domain: { y: [0, Math.max(scale, 1)] } },
    children: [
      {
        component: 'ChartStack',
        children: segments.filter((s) => s.count > 0).map((s) => ({
          component: 'ChartBar',
          props: {
            data: [{ x: name, y: s.count, name: s.label }],
            barWidth: 8,
            style: { data: { fill: s.color, stroke: 'var(--pf-t--global--background--color--primary--default)', strokeWidth: 2 } },
          },
        })),
      },
    ],
  };
}

/** A count for each period, side by side from zero, the latest at the end (design system spec 5.1, Figures). */
function periods(name: string, said: string, parts: BriefingPart[]): ViewNode {
  return {
    component: 'Chart',
    props: { ariaTitle: name, ariaDesc: said, height: 72, showAxis: false, padding: { top: 0, bottom: 0, left: 0, right: 0 }, domainPadding: { x: 12 }, domain: { y: [0, Math.max(...parts.map((p) => p.count))] } },
    children: [{ component: 'ChartBar', props: { data: parts.map((p) => ({ x: p.label, y: p.count })), barWidth: 12, style: { data: { fill: fill(400) } } } }],
  };
}

/** What a share says: "10 of 240 planned enrollment", or that nobody has recorded it. */
const shareSaid = (f: BriefingFigure) =>
  f.count === undefined ? 'Not recorded yet' : f.whole ? `${f.count} of ${f.whole.count}${f.whole.label ? ` ${inText(f.whole.label)}` : ''}` : String(f.count);

function tile(f: BriefingFigure, opens: Opens): ViewNode {
  const health = f.health ? HEALTH[f.health] : undefined;
  const under = f.count === undefined ? 'not recorded yet' : f.whole ? `of ${f.whole.count}${f.whole.label ? ` ${inText(f.whole.label)}` : ''}` : undefined;
  const asOf = f.asOf ? `as of ${formatDate(f.asOf)}` : f.on ? `${f.on.label} ${formatDate(f.on.date)}` : undefined;
  return {
    component: 'GridItem',
    props: { span: 6, md: 3 },
    children: [
      {
        component: 'Card',
        props: { isFullHeight: true, isCompact: true },
        ...(f.opens && f.count ? opens(f.key) : {}),
        children: [
          { component: 'CardTitle', props: { label: f.label, component: 'h4' } },
          {
            component: 'CardBody',
            children: [
              {
                component: 'Stack',
                props: { hasGutter: true },
                children: [
                  { component: 'StackItem', props: { isFilled: true }, children: [{ component: 'Content', props: { label: f.count === undefined ? '–' : String(f.count), isEditorial: true } }, ...[under, asOf].flatMap((s) => (s ? [text(s, 'small')] : []))] },
                  ...(health ? [{ component: 'StackItem', children: [{ component: 'Label', props: { label: health.label, status: health.status, isCompact: true } }] } as ViewNode] : []),
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

/** A share, or a spread: what it shows decides how it is drawn (design system spec 5.1, Figures). */
function shape(f: BriefingFigure, opens: Opens): ViewNode[] {
  if (f.reading === 'share') {
    const said = shareSaid(f);
    const [count, whole] = [f.count ?? 0, f.whole?.count];
    const names = f.pluralLabel && f.typeLabel ? counted(count, f.typeLabel, f.pluralLabel) : undefined;
    return [
      text(said),
      ...(whole ? [bar(f.label, `${said}.`, [{ label: 'So far', count: Math.min(count, whole), color: fill(400) }, { label: 'Still to come', count: Math.max(whole - count, 0), color: REST }], whole)] : []),
      ...(f.opens && count && names ? [flexOf([link(`See the ${names}`, opens(f.key))])] : []),
      ...(f.asOf ? [quietId(`As reported for ${formatDate(f.asOf)}`)] : []),
    ];
  }
  const parts = f.parts ?? [];
  const said = `${counted(f.count ?? 0, f.typeLabel ?? 'object', f.pluralLabel ?? 'objects')}: ${parts.map((p) => `${p.label} ${p.count}`).join(', ')}.`;
  if (f.period) {
    // Fewer than three periods are given in words; one in which nothing happened is a gap in the bars, and needs no link.
    const links = parts.filter((p) => p.count).map((p) => link(`${p.label} ${p.count}`, opens(f.key, p.key)));
    return [...(parts.length > 2 ? [periods(f.label, said, parts)] : []), { component: 'Flex', props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' } }, children: links }];
  }
  if (f.ordered) {
    const total = parts.reduce((sum, p) => sum + p.count, 0);
    const colors = parts.map((_, i) => fill(rampStep(i, parts.length)));
    return [
      bar(f.label, said, parts.map((p, i) => ({ ...p, color: colors[i] })), total),
      { component: 'Flex', props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' } }, children: parts.map((p, i) => link(`${p.label} ${p.count}`, opens(f.key, p.key), colors[i])) },
    ];
  }
  const longest = Math.max(...parts.map((p) => p.count));
  return [
    group(
      parts.slice(0, MOST_PARTS).map((p) =>
        group([flexOf([link(p.title ? `${p.title} ${p.count}` : `${p.label} ${p.count}`, opens(f.key, p.key)), ...(p.title ? [quietId(p.label)] : [])]), bar(p.label, `${p.label}: ${p.count}.`, [{ label: p.label, count: p.count, color: fill(400) }], longest)], 'gapXs'),
      ),
      'gapSm',
    ),
    ...(parts.length > MOST_PARTS ? [flexOf([link(`And ${parts.length - MOST_PARTS} more`, opens(f.key))])] : []),
  ];
}

const shapeCard = (f: BriefingFigure, opens: Opens): ViewNode => ({
  component: 'GridItem',
  props: { span: 12, lg: 6 },
  children: [{ component: 'Card', props: { isFullHeight: true, isCompact: true }, children: [{ component: 'CardTitle', props: { label: f.label, component: 'h3' } }, { component: 'CardBody', children: [group(shape(f, opens))] }] }],
});

const row = (o: ObjectSummary): ViewNode => ({
  component: 'Flex',
  props: { gap: { default: 'gapSm' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsBaseline' } },
  children: [{ component: 'Button', props: { label: o.title, variant: 'link', isInline: true }, opens: o.iri }, quietId(o.identifier), ...stateLabels(o)],
});

function list(f: BriefingFigure, opens: Opens): ViewNode {
  const shown = f.objects ?? [];
  return group([title(f.label), ...shown.map(row), ...((f.count ?? 0) > shown.length ? [flexOf([link(`See all ${f.count}`, opens(f.key))])] : [])]);
}

/** A step open on the object itself: whose it is, in a line. Its button is in the object's header, so it is not repeated. */
const step = ({ label, mine, roles }: BriefingStep): ViewNode =>
  text(mine ? `${label} is yours to do now.` : roles.length ? `${label} waits for the ${roles.length > 1 ? `${roles.slice(0, -1).join(', ')} or ${roles.at(-1)}` : roles[0]}.` : `${label} waits, and nobody holds a role that may do it now.`);

const grid = (children: ViewNode[]): ViewNode => ({ component: 'Grid', props: { hasGutter: true }, children });
/** A tier's figures in a grid, then those past its limit on request. */
const tiled = (tier: BriefingFigures, draw: (f: BriefingFigure) => ViewNode, what: [string, string]): ViewNode[] => [
  grid(tier.shown.map(draw)),
  ...(tier.more.length ? [more([grid(tier.more.map(draw))], what, tier.more.length)] : []),
];

/** Which briefing it is, for which role, and what each figure counts; for an owner of the type, the way to change it. */
function why(b: BriefingView, object?: string): ViewNode {
  const from = b.briefings.map((x) =>
    x.reference ? `${x.label}, version ${x.version}: how the platform briefs anyone on something of this kind.` : `${x.label}, version ${x.version}${x.role ? `, for the ${x.role}` : ''}. It adapts ${x.adapts}.`,
  );
  const figures = [b.vitalSigns, b.shape, b.specifics].flatMap((t) => [...t.shown, ...t.more]);
  return {
    component: 'ExpandableSection',
    props: { toggleTextCollapsed: 'Why this overview', toggleTextExpanded: 'Hide why this overview' },
    children: [
      group([
        ...from.map((f) => text(f)),
        ...(b.verdict.model ? [text(`Its opening sentence was worded by ${b.verdict.model} from the figures below it. The health is the platform’s.`)] : []),
        ...(b.verdict.reason ? [text(b.verdict.reason)] : []),
        ...(b.scoped ? [text('Its figures cover only what your assignments reach.')] : []),
        ...(figures.length
          ? [
              {
                component: 'DescriptionList',
                props: { isCompact: true },
                children: figures.map((f) => ({
                  component: 'DescriptionListGroup',
                  children: [
                    { component: 'DescriptionListTerm', props: { label: f.label } },
                    { component: 'DescriptionListDescription', children: [text(f.comment)] },
                  ],
                })),
              } as ViewNode,
            ]
          : []),
        ...(b.mayChange && object ? [flexOf([{ component: 'Button', props: { label: 'Change this overview', variant: 'secondary', size: 'sm' }, action: { method: PROPOSE_OVERVIEW, target: object } }])] : []),
      ]),
    ],
  };
}

/** The verdict's sentence. Where a model may word it, its place holds two lines, so what is below does not move when it comes. */
const sentence = ({ sentence: label, model, mayBeWorded }: BriefingView['verdict']): ViewNode => ({
  component: 'Content',
  props: { label, isEditorial: true, ...(model || mayBeWorded ? { holdsLines: 2 } : {}) },
  ...(model ? { children: [{ component: 'Tooltip', props: { content: `Worded by ${model}` }, children: [{ component: 'Label', props: { label: 'Worded by AI', color: 'purple', isCompact: true } }] }] } : {}),
});

/** The briefing's tiers, each a section of the overview, in order, then why it is this one. */
export function briefingTiers(b: BriefingView, field: string, object?: string, explained = true): ViewNode[] {
  const opens: Opens = (key, part) => ({ fills: { field, value: figureTab(key, part) } });
  const health = b.verdict.health ? HEALTH[b.verdict.health] : undefined;
  const { next = [], mine, held } = b.yourMove;
  const tiers: ViewNode[] = [
    {
      component: 'Flex',
      props: { gap: { default: 'gapSm' }, flexWrap: { default: b.verdict.model || b.verdict.mayBeWorded ? 'nowrap' : 'wrap' }, alignItems: { default: 'alignItemsBaseline' } },
      // The health is never cut short to make room for a long sentence.
      children: [...(health ? [{ component: 'FlexItem', props: { flex: { default: 'flexNone' } }, children: [{ component: 'Label', props: { label: health.label, status: health.status } }] } as ViewNode] : []), sentence(b.verdict)],
    },
  ];
  if (next.length || mine.length || held.length) {
    tiers.push(
      group([
        title('Your move'),
        ...next.map(step),
        ...(mine.length ? [flexOf(mine.map((w) => ({ component: 'Button', props: { label: `${w.label} · ${w.count}`, variant: 'secondary', size: 'sm' }, ...opens(w.key) })))] : next.length ? [] : [text('Nothing in here is yours to do now.')]),
        ...(held.length
          ? [
              {
                component: 'Flex',
                props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' }, alignItems: { default: 'alignItemsBaseline' } },
                children: [quietId('Held by:'), ...held.map((h) => link(`${h.role ?? 'nobody'} ${h.count}`, opens(h.key)))],
              } as ViewNode,
            ]
          : []),
      ]),
    );
  }
  if (b.vitalSigns.shown.length) tiers.push(group([title('Vital signs'), ...tiled(b.vitalSigns, (f) => tile(f, opens), ['vital sign', 'vital signs'])]));
  if (b.shape.shown.length) tiers.push(group(tiled(b.shape, (f) => shapeCard(f, opens), ['figure', 'figures'])));
  for (const f of b.specifics.shown) tiers.push(list(f, opens));
  // What stops a briefing being used is told only to whoever can put it right (platform spec 3.3, Checked, and never in the way).
  for (const r of b.refused ?? []) {
    tiers.push({ component: 'Alert', props: { variant: 'warning', title: `${r.label} is not used until it is put right`, isInline: true, component: 'h3' }, children: r.problems.map((p) => text(p)) });
  }
  if (explained) tiers.push(why(b, object));
  return tiers;
}
