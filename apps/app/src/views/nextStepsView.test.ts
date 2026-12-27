import { describe, expect, it } from 'vitest';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { validateView } from '@pablo/pack-patternfly/validateView';
import type { NextStepsResult } from '../data/client';
import { withNextSteps } from './nextStepsView';

// Next steps in the outcome's Alert (platform spec 5.4; design system spec 5.1, After every commit).
const notice: ViewNode = { component: 'Alert', props: { variant: 'success', title: 'Triage done on SC-004', isInline: true, component: 'p' }, children: [{ component: 'Content', props: { label: 'Workflow: received → triaged' } }] };
const object = { iri: 'https://example.org/pablo-data/SC-004', identifier: 'SC-004', type: 'urn:t', typeLabel: 'Safety Case', title: 'A case', pluralLabel: 'Safety Cases', state: {} };
const step = { object, method: 'https://w3id.org/pablo/Assess', label: 'Assess', archetype: { archetype: 'urn:FillIn', label: 'Fill in' }, why: 'Workflow is now triaged' };
const valid = (root: ViewNode) => expect(validateView({ pattern: 'card-view', because: 't', root }).errors).toEqual([]);
const labels = (node: ViewNode): string[] => [...(typeof node.props?.label === 'string' ? [node.props.label] : []), ...(node.children ?? []).flatMap(labels)];

describe('next steps in the outcome', () => {
  it('leave the outcome as it is until they are asked for, and when none is opened', () => {
    expect(withNextSteps(notice)).toBe(notice);
    expect(withNextSteps(notice, { steps: [], handedOn: [], chosenBy: 'ontology' })).toBe(notice);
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
    const result: NextStepsResult = { steps: [step], handedOn: [], chosenBy: 'ontology' };
    const shown = withNextSteps(notice, result);
    valid(shown);
    expect(labels(shown)).toEqual(['Workflow: received → triaged', 'Next steps', 'Assess SC-004', 'Workflow is now triaged']);
    const button = JSON.stringify(shown).match(/\{"component":"Button"[^}]*\}[^}]*\}[^}]*\}/)?.[0];
    expect(button).toContain(`"action":{"method":"${step.method}","target":"${object.iri}"}`);
    // Found without a model: no AI cue.
    expect(JSON.stringify(shown)).not.toContain('Suggested by AI');
  });

  it('say under the steps why a connected model did not choose them', () => {
    const reason = 'The model could not choose next steps, so they come in To do order. Claude rejected the API key.';
    const shown = withNextSteps(notice, { steps: [step], handedOn: [], chosenBy: 'ontology', reason });
    valid(shown);
    expect(labels(shown)).toEqual(['Workflow: received → triaged', 'Next steps', 'Assess SC-004', 'Workflow is now triaged', reason]);
  });

  it('mark steps a model chose with the AI cue, naming the model', () => {
    const shown = withNextSteps(notice, { steps: [{ ...step, why: 'Serious and unexpected: causality decides the report.' }], handedOn: [], chosenBy: 'model', model: 'fake-model-1' });
    valid(shown);
    expect(labels(shown)).toEqual(['Workflow: received → triaged', 'Next steps', 'Suggested by AI', 'Assess SC-004', 'Serious and unexpected: causality decides the report.']);
    expect(JSON.stringify(shown)).toContain('"content":"Chosen by fake-model-1"');
  });

  it('offer an Add as a link that opens the create form inside its object', () => {
    const patient = { ...object, iri: 'https://example.org/pablo-data/PT-08', identifier: 'PT-08', typeLabel: 'Patient' };
    const add = { object: patient, method: 'https://w3id.org/pablo/platform#Create', label: 'Add Visit', archetype: step.archetype, why: 'PT-08 was just created', adds: { type: 'https://w3id.org/pablo/Visit', typeLabel: 'Visit' } };
    const shown = withNextSteps(notice, { steps: [add], handedOn: [], chosenBy: 'ontology' });
    valid(shown);
    expect(labels(shown)).toEqual(['Workflow: received → triaged', 'Next steps', 'Add Visit to PT-08', 'PT-08 was just created']);
    expect(JSON.stringify(shown)).toContain(`"creates":"${add.adds.type}","within":"${patient.iri}"`);
    expect(JSON.stringify(shown)).not.toContain('"action"');
  });
});

describe('work handed on in the outcome', () => {
  const submission = { ...object, iri: 'https://example.org/pablo-data/SUB-2', identifier: 'SUB-2', typeLabel: 'Submission' };
  const work = { object: submission, method: 'https://w3id.org/pablo/Submit', label: 'Submit', people: [], roles: [] as string[] };

  it('says who holds it and why it is not the person’s, as text, set apart from the next steps', () => {
    const shown = withNextSteps(notice, {
      steps: [step],
      handedOn: [{ ...work, people: [{ name: 'Dev Raman', namedAs: 'reviewer' }], why: 'Prepared by you, so someone else must submit it' }],
      chosenBy: 'ontology',
    });
    valid(shown);
    expect(labels(shown)).toEqual([
      'Workflow: received → triaged',
      'Next steps',
      'Assess SC-004',
      'Workflow is now triaged',
      'Handed on',
      'Submit SUB-2 · with Dev Raman, the reviewer you named',
      'Prepared by you, so someone else must submit it',
    ]);
    // Never a button: the work is not the person’s to take.
    expect(JSON.stringify(shown).match(/"component":"Button"/g)).toHaveLength(1);
    // The next steps and the work handed on are groups of their own.
    const [group] = shown.children ?? [];
    expect(group.children?.[1].props?.gap).toEqual({ default: 'gapMd' });
  });

  it('stands alone when nothing is offered, names roles when nobody was named, and warns when nobody holds it', () => {
    const roles = withNextSteps(notice, { steps: [], handedOn: [{ ...work, roles: ['Drug Safety Physician', 'Access Steward'] }], chosenBy: 'ontology' });
    valid(roles);
    expect(labels(roles)).toEqual(['Workflow: received → triaged', 'Handed on', 'Submit SUB-2 · with a Drug Safety Physician or an Access Steward']);
    const nobody = withNextSteps(notice, { steps: [], handedOn: [{ ...work, nobody: true }], chosenBy: 'ontology' });
    valid(nobody);
    expect(labels(nobody)).toContain('Submit SUB-2 · nobody holds a role that may do this now');
    expect(JSON.stringify(nobody)).toContain('"name":"exclamation-triangle","status":"warning"');
  });
});
