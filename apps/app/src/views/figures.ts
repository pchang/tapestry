import type { ViewNode } from '@pablo/pack-patternfly/catalog';

/** How figures are drawn, wherever they are: a briefing, the summary of a list or Home (design system spec 5.1, Figures). */

/** The most parts of a spread shown before "more". */
export const MOST_PARTS = 6;

/**
 * The brand chart ramp's step for a stage (design system spec 1, Visual style): the first stage step 100, the last 500,
 * spread evenly between.
 */
export function rampStep(index: number, stages: number): number {
  if (stages <= 1) return 300;
  return Math.round(1 + (index * 4) / (stages - 1)) * 100;
}

/** The rest of a whole not yet reached: quiet in light and dark, so it is never mistaken for what is filled. */
export const REST = 'var(--pf-t--global--border--color--default)';
export const fill = (step: number) => `var(--pf-t--chart--color--green--${step})`;

/** One thin bar, drawn from zero to the scale's end, its segments apart by a sliver of the surface. */
export function bar(name: string, said: string, segments: { label: string; count: number; color: string }[], scale: number): ViewNode {
  // With nothing to count the bar is all rest, so it keeps its place.
  const drawn = segments.some((s) => s.count > 0) ? segments.filter((s) => s.count > 0) : [{ label: 'None', count: Math.max(scale, 1), color: REST }];
  return {
    component: 'Chart',
    props: { ariaTitle: name, ariaDesc: said, height: 16, horizontal: true, showAxis: false, padding: { top: 0, bottom: 0, left: 0, right: 0 }, domain: { y: [0, Math.max(scale, 1)] } },
    children: [
      {
        component: 'ChartStack',
        children: drawn.map((s) => ({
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
