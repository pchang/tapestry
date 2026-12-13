import type { ViewNode } from '@tapestry/pack-patternfly/catalog';
import type { NextStepsResult } from '../data/client';
import { text } from './orientView';

/**
 * Next steps (platform spec 5.4; design system spec 5.1, After every commit), in the outcome's own Alert, so they are
 * offered where the person is. While they are found, a spinner says so; the Alert never waits for them. Each step is a
 * link button named for its method and object, with why it comes next under it. Steps a model chose carry the AI cue.
 */
export type NextStepsState = 'finding' | NextStepsResult;

export function withNextSteps(notice: ViewNode, state?: NextStepsState): ViewNode {
  if (!state || notice.component !== 'Alert') return notice;
  if (state === 'finding') {
    return append(notice, {
      component: 'Flex',
      props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' }, flexWrap: { default: 'nowrap' } },
      children: [{ component: 'Spinner', props: { size: 'sm', 'aria-valuetext': 'Finding next steps' } }, text('Finding next steps', 'small')],
    });
  }
  // A change that opens nothing to the person, or that next steps could not be found for, shows only what changed.
  if (!state.steps.length) return notice;
  const heading: ViewNode = {
    component: 'Flex',
    props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' } },
    children: [
      text('Next steps'),
      ...(state.chosenBy === 'model' && state.model
        ? [{ component: 'Tooltip', props: { content: `Chosen by ${state.model}` }, children: [{ component: 'Label', props: { label: 'Suggested by AI', color: 'purple', isCompact: true } }] }]
        : []),
    ],
  };
  const steps: ViewNode[] = state.steps.map((step) => ({
    component: 'Flex',
    props: { direction: { default: 'column' }, gap: { default: 'gapNone' } },
    children: [
      { component: 'Button', props: { label: `${step.label} ${step.object.identifier}`, variant: 'link', isInline: true }, action: { method: step.method, target: step.object.iri } },
      text(step.why, 'small'),
    ],
  }));
  return append(notice, { component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapSm' } }, children: [heading, ...steps] });
}

/**
 * Groups by proximity (design system spec 4.5): what changed stays one tight group, and the next steps sit apart from it as a
 * group of their own, so "Next steps" does not read as one more line of the change.
 */
function append(notice: ViewNode, node: ViewNode): ViewNode {
  const changed: ViewNode = { component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapNone' } }, children: notice.children ?? [] };
  return { ...notice, children: [{ component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapMd' } }, children: [changed, node] }] };
}
