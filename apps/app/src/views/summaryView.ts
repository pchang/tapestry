import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import type { ListStatistic, ListSummary, ObjectSummary } from '../data/client';
import { bar, fill, rampStep, REST } from './figures';
import { group } from './layout';
import { LIST_FILTER_FIELD, shownOf, token } from './narrowing';

/**
 * The summary of a list (platform spec 5.2, Summary of a list; design system spec 4.3): what describes a set of like
 * objects, above its bar. Each part of a statistic is one of Filter's values, chosen and taken away here as it is there.
 */

/** The field that holds whether the summary is open, kept on the device, and its two values. */
export const LIST_SUMMARY_FIELD = 'listSummary';
export const SUMMARY_OPEN = 'open';
export const SUMMARY_CLOSED = 'closed';
/** The most parts of a spread shown, so the row stays lower than the cards beneath it; the rest are in Filter. */
const MOST_SPREAD = 3;

const text = (label: string, component?: 'small'): ViewNode => ({ component: 'Content', props: component ? { label, component } : { label } });
const said = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

function part(s: ListStatistic, p: { value: string; label: string; count: number }, chosen: ReadonlySet<string>, chartColor?: string): ViewNode {
  const own = token(s.key, p.value);
  const isChosen = chosen.has(own);
  const next = isChosen ? [...chosen].filter((t) => t !== own) : [...chosen, own];
  return {
    component: 'Button',
    props: { label: `${p.label} ${said(p.count)}`, variant: 'link', isInline: true, isChosen, ...(chartColor ? { chartColor } : {}) },
    fills: { field: LIST_FILTER_FIELD, value: next.join(' ') },
  };
}

/** A bar with its words held close beneath, so they are never read with the next bar down. */
const drawn = (theBar: ViewNode, words: ViewNode) => group([theBar, words], 'gapNone');

function amountShape({ label, amount }: ListStatistic, shown: number): ViewNode[] {
  if (!amount || amount.lowest === undefined || amount.middle === undefined || amount.highest === undefined) return [text('None of those shown has one.')];
  const { lowest, middle, highest, unit } = amount;
  const words = `Lowest ${said(lowest)}, middle ${said(middle)}, highest ${said(highest)}${unit ? ` ${unit}` : ''}`;
  return [
    // The line runs from the lowest to the highest, parted at the middle.
    highest > lowest ? drawn(bar(label, `${words}.`, [{ label: 'Lowest to middle', count: middle - lowest, color: fill(300) }, { label: 'Middle to highest', count: highest - middle, color: fill(300) }], highest - lowest), text(words)) : text(words),
    ...(amount.count < shown ? [text(`${amount.count} of ${shown} have one`, 'small')] : []),
  ];
}

function shape(s: ListStatistic, summary: ListSummary, chosen: ReadonlySet<string>): ViewNode[] {
  if (s.kind === 'amount') return amountShape(s, summary.count);
  const parts = s.parts ?? [];
  if (s.ordered) {
    // None is no stage, so it is outside the ramp.
    const stages = parts.filter((p) => p.value !== 'none').length;
    const colors = parts.map((p, i) => (p.value === 'none' ? REST : fill(rampStep(i, stages))));
    return [
      drawn(bar(s.label, `${parts.map((p) => `${p.label} ${p.count}`).join(', ')}.`, parts.map((p, i) => ({ ...p, color: colors[i] })), parts.reduce((sum, p) => sum + p.count, 0)),
      { component: 'Flex', props: { gap: { default: 'gapMd' }, flexWrap: { default: 'wrap' } }, children: parts.map((p, i) => part(s, p, chosen, colors[i])) }),
    ];
  }
  const most = s.kind === 'attention' ? parts.length : MOST_SPREAD;
  return [
    // Each is a share of the objects shown: its bar, then its words, as for stages, so the bars of a row line up.
    group(parts.slice(0, most).map((p) => drawn(bar(p.label, `${p.label}: ${p.count}.`, [{ label: p.label, count: p.count, color: fill(400) }, { label: 'The rest', count: summary.count - p.count, color: REST }], summary.count), { component: 'Flex', children: [part(s, p, chosen, fill(400))] })), 'gapMd'),
    ...(parts.length > most ? [text(`${parts.length - most} more in Filter`, 'small')] : []),
  ];
}

/** A row of up to four figures on one card, under a heading that puts them away. */
export function listSummary(summary: ListSummary, listed: ObjectSummary[], chosen: ReadonlySet<string>, heading: 'h2' | 'h3'): ViewNode {
  const name = summary.count < summary.of ? `Summary of ${shownOf(summary.count, listed)}` : 'Summary';
  const inner = heading === 'h2' ? 'h3' : 'h4';
  // On a page they share one row when it is wide; in the object panel there is room for two.
  const across = heading === 'h2' ? { span: 12, md: 6, lg: Math.max(3, Math.min(6, 12 / summary.statistics.length)) } : { span: 12, lg: 6 };
  return {
    component: 'Card',
    props: { isCompact: true },
    children: [
      {
        component: 'CardBody',
        children: [
          {
            component: 'ExpandableSection',
            props: { toggleTextCollapsed: name, toggleTextExpanded: name, toggleWrapper: heading },
            field: LIST_SUMMARY_FIELD,
            children: [
              {
                component: 'Grid',
                props: { hasGutter: true },
                children: summary.statistics.map((s) => ({
                  component: 'GridItem',
                  props: across,
                  children: [group([{ component: 'Title', props: { label: s.label, headingLevel: inner, size: 'md' } }, ...shape(s, summary, chosen)], 'gapXs')],
                })),
              },
            ],
          },
        ],
      },
    ],
  };
}
