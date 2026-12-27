import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import type { HandedOnView, NextStepsResult } from '../data/client';
import { text } from './orientView';

/**
 * Next steps (platform spec 5.4; design system spec 5.1, After every commit), in the outcome's own Alert, so they are
 * offered where the person is. While they are found, a spinner says so; the Alert never waits for them. Each step is a
 * link button named for its method and object, with why it comes next under it; an Add opens the create form inside its
 * object. Steps a model chose carry the AI cue. Work the change handed on to others follows, as plain text: never a button.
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
  const groups: ViewNode[] = [];
  if (state.steps.length) groups.push(nextSteps(state));
  if (state.handedOn?.length) groups.push(handedOn(state.handedOn));
  if (!groups.length) return notice;
  return append(notice, groups.length === 1 ? groups[0] : { component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapMd' } }, children: groups });
}

function nextSteps(state: NextStepsResult): ViewNode {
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
      step.adds
        ? // An Add opens the create form with the object it goes inside already given, as that object's tab does.
          { component: 'Button', props: { label: `${step.label} to ${step.object.identifier}`, variant: 'link', isInline: true }, creates: step.adds.type, within: step.object.iri }
        : { component: 'Button', props: { label: `${step.label} ${step.object.identifier}`, variant: 'link', isInline: true }, action: { method: step.method, target: step.object.iri } },
      text(step.why, 'small'),
    ],
  }));
  return { component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapSm' } }, children: [heading, ...steps, ...(state.reason ? [text(state.reason, 'small')] : [])] };
}

/** Who holds a piece of work, in words: the people the change named, else the roles that may do it. */
export function holderOf(work: HandedOnView): string {
  if (work.people.length) return `with ${work.people.map((p) => `${p.name}, the ${p.namedAs} you named`).join(' or ')}`;
  const article = (role: string) => (/^[aeiou]/i.test(role) ? `an ${role}` : `a ${role}`);
  return `with ${work.roles.map(article).join(' or ')}`;
}

/** Handed on (design system spec 5.1): the work, who holds it and why it is not the person's, as text, never a button. */
function handedOn(work: HandedOnView[]): ViewNode {
  return {
    component: 'Flex',
    props: { direction: { default: 'column' }, gap: { default: 'gapSm' } },
    children: [
      text('Handed on'),
      ...work.map((w): ViewNode => {
        const what = `${w.label} ${w.object.identifier}`;
        const line: ViewNode = w.nobody
          ? {
              component: 'Flex',
              props: { gap: { default: 'gapSm' }, alignItems: { default: 'alignItemsCenter' } },
              children: [{ component: 'Icon', props: { name: 'exclamation-triangle', status: 'warning', size: 'sm', 'aria-label': 'Warning' } }, text(`${what} · nobody holds a role that may do this now`)],
            }
          : text(`${what} · ${holderOf(w)}`);
        return w.why ? { component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapNone' } }, children: [line, text(w.why, 'small')] } : line;
      }),
    ],
  };
}

/**
 * Groups by proximity (design system spec 4.5): what changed stays one tight group, and the next steps sit apart from it as a
 * group of their own, so "Next steps" does not read as one more line of the change.
 */
function append(notice: ViewNode, node: ViewNode): ViewNode {
  const changed: ViewNode = { component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapNone' } }, children: notice.children ?? [] };
  return { ...notice, children: [{ component: 'Flex', props: { direction: { default: 'column' }, gap: { default: 'gapMd' } }, children: [changed, node] }] };
}
