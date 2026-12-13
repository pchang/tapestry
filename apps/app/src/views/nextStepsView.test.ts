import { describe, expect, it } from 'vitest';
import type { ViewNode } from '@tapestry/pack-patternfly/catalog';
import { validateView } from '@tapestry/pack-patternfly/validateView';
import type { NextStepsResult } from '../data/client';
import { withNextSteps } from './nextStepsView';

// Next steps in the outcome's Alert (platform spec 5.4; design system spec 5.1, After every commit).
const notice: ViewNode = { component: 'Alert', props: { variant: 'success', title: 'Triage done on SC-004', isInline: true, component: 'p' }, children: [{ component: 'Content', props: { label: 'Workflow: received → triaged' } }] };
const object = { iri: 'https://example.org/lsh-data/SC-004', identifier: 'SC-004', type: 'urn:t', typeLabel: 'Safety Case', title: 'A case', pluralLabel: 'Safety Cases', state: {} };
const step = { object, method: 'https://w3id.org/lsh/Assess', label: 'Assess', archetype: { archetype: 'urn:FillIn', label: 'Fill in' }, why: 'Workflow is now triaged' };
const valid = (root: ViewNode) => expect(validateView({ pattern: 'card-view', because: 't', root }).errors).toEqual([]);
const labels = (node: ViewNode): string[] => [...(typeof node.props?.label === 'string' ? [node.props.label] : []), ...(node.children ?? []).flatMap(labels)];

describe('next steps in the outcome', () => {
  it('leave the outcome as it is until they are asked for, and when none is opened', () => {
    expect(withNextSteps(notice)).toBe(notice);
    expect(withNextSteps(notice, { steps: [], chosenBy: 'ontology' })).toBe(notice);
  });

  it('say they are being found, beneath what changed, without holding it up', () => {
    const finding = withNextSteps(notice, 'finding');
    valid(finding);
    // What changed stays one tight group; the next steps are a group of their own, set apart from it.
    const [group] = finding.children ?? [];
    expect(group.props?.gap).toEqual({ default: 'gapMd' });
    expect(group.children?.[0].props?.gap).toEqual({ default: 'gapNone' });
    expect(group.children?.[0].children).toEqual(notice.children);
    expect(labels(finding)).toEqual(['Workflow: received → triaged', 'Finding next steps']);
    expect(JSON.stringify(finding)).toContain('"component":"Spinner"');
  });

  it('offer each step as a link named for its method and object, with why, and run it on that object', () => {
    const result: NextStepsResult = { steps: [step], chosenBy: 'ontology' };
    const shown = withNextSteps(notice, result);
    valid(shown);
    expect(labels(shown)).toEqual(['Workflow: received → triaged', 'Next steps', 'Assess SC-004', 'Workflow is now triaged']);
    const button = JSON.stringify(shown).match(/\{"component":"Button"[^}]*\}[^}]*\}[^}]*\}/)?.[0];
    expect(button).toContain(`"action":{"method":"${step.method}","target":"${object.iri}"}`);
    // Found without a model: no AI cue.
    expect(JSON.stringify(shown)).not.toContain('Suggested by AI');
  });

  it('mark steps a model chose with the AI cue, naming the model', () => {
    const shown = withNextSteps(notice, { steps: [{ ...step, why: 'Serious and unexpected: causality decides the report.' }], chosenBy: 'model', model: 'claude-opus-5-5' });
    valid(shown);
    expect(labels(shown)).toEqual(['Workflow: received → triaged', 'Next steps', 'Suggested by AI', 'Assess SC-004', 'Serious and unexpected: causality decides the report.']);
    expect(JSON.stringify(shown)).toContain('"content":"Chosen by claude-opus-5-5"');
  });
});
