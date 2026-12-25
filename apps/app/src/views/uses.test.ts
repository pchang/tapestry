import { describe, expect, it, vi } from 'vitest';
import { validateView } from '@pablo/pack-patternfly/validateView';
import { NS } from '@pablo/core/ontology/ontology';
import { withSeed } from '@pablo/core/test/lifeSciences';
import type { ProposalView } from '../data/client';
import { buildComposeView, buildSignView, buildStartView, needsYouAlert } from './composeView';
import { fillEmpty, proposedSection, type ProposalState } from './proposalView';

// Each test builds a gateway of its own.
vi.setConfig({ testTimeout: 30_000 });

// The uses a problem class adds to whatever pattern the archetype draws (design system spec 5.1, Uses and Problem classes).
const chloe = { person: `${NS.d}person-chloe` };
const ben = { person: `${NS.d}person-ben` };
const sam = { person: `${NS.d}person-sam` };
const marcus = { person: `${NS.d}person-marcus`, role: `${NS.ls}ClinicalOperationsLead` };
const ls = (local: string) => `${NS.ls}${local}`;

type Node = { component: string; props?: Record<string, unknown>; children?: Node[]; field?: string; fills?: { field: string; value: string } };
const nodesOf = (node: unknown): Node[] => {
  const n = node as Node;
  return [n, ...(n.children ?? []).flatMap(nodesOf)];
};
const labels = (node: unknown) => nodesOf(node).map((n) => n.props?.label).filter((l): l is string => typeof l === 'string');
const groupOf = (root: unknown, label: string) => nodesOf(root).find((n) => n.component === 'FormGroup' && n.props?.label === label)!;
const warnings = (root: unknown) => nodesOf(root).filter((n) => n.component === 'Alert' && n.props?.title === "This can't be undone");

/** A proposal as the gateway gives one, for a skill that proposes these inputs: none in either world does yet. */
const proposalOf = (values: { name: string; label: string; value: string; valueLabel: string }[], ranBy: ProposalView['ranBy'] = { procedure: 'ref' }): ProposalState => ({
  status: 'ready',
  result: {
    proposals: [
      {
        proposal: 'urn:proposal', skill: 'urn:skill', label: 'Case assessment', version: '1.0', method: 'urn:m', ranBy,
        reasoning: 'The narrative reports hospitalisation, and the reference safety information does not list the event.',
        values: values.map((v) => ({ ...v, restsOn: [] })), restsOn: [], generatedAt: '2026-12-25T00:00:00Z',
      },
    ],
    notRun: [],
  },
});

describe('Irreversible commit', () => {
  it('warns before the action, after the preview, where the steps reach a point of no return, and keeps the action primary', async () => {
    const g = withSeed();
    const lock = await g.compose(ben, 'ST-01', ls('LockStudy'));
    expect(lock.steps.map((s) => s.label)).toContain('Point of no return');
    const view = buildComposeView(lock, { status: 'incomplete' });
    expect(validateView(view).errors).toEqual([]);
    expect(warnings(view.root)).toHaveLength(1);
    expect(labels(warnings(view.root)[0])).toContain('There is no method that reverses it.');
    const text = labels(view.root);
    expect(text.indexOf('What will change')).toBeLessThan(text.indexOf('There is no method that reverses it.'));
    const action = nodesOf(view.root).find((n) => n.component === 'Button' && n.props?.label === lock.label)!;
    expect(action.props?.variant).toBe('primary');
  });

  it('warns on the Sign step, above the name, for a method signed at a point of no return', async () => {
    const g = withSeed();
    const submit = await g.compose(chloe, 'SUB-1', ls('Submit'));
    const view = buildSignView(submit, { status: 'incomplete' }, {});
    expect(validateView(view).errors).toEqual([]);
    const [review, sign] = nodesOf(view.root).filter((n) => n.component === 'WizardStep');
    expect(warnings(review)).toEqual([]);
    expect(warnings(sign)).toHaveLength(1);
    const text = labels(sign);
    expect(text.indexOf('There is no method that reverses it.')).toBeLessThan(text.indexOf('Type your full name to sign'));
  });

  it('warns in Start and track too, and says nothing where the change can be undone', async () => {
    const g = withSeed();
    const randomize = await g.compose(sam, 'PT-01', ls('Randomize'));
    expect(warnings(buildComposeView(randomize, { status: 'incomplete' }).root)).toHaveLength(1);
    const simulate = await g.compose(marcus, 'SSC-1', ls('RunTrialSimulation'));
    expect(warnings(buildStartView(simulate, { status: 'incomplete' }).root)).toEqual([]);
    const triage = await g.compose(chloe, 'SC-004', ls('Triage'));
    expect(warnings(buildComposeView(triage, { status: 'incomplete' }).root)).toEqual([]);
  });
});

describe('Give a reason', () => {
  it('is a text area in the person’s own words, empty, saying it is recorded', async () => {
    const g = withSeed();
    const unblind = await g.compose(chloe, 'PT-01', ls('UnblindPatient'));
    const reason = unblind.inputs.find((i) => i.reason)!;
    const view = buildComposeView(unblind, { status: 'incomplete' });
    expect(validateView(view).errors).toEqual([]);
    const group = groupOf(view.root, reason.label);
    expect(nodesOf(group).filter((n) => n.field === reason.name).map((n) => n.component)).toEqual(['TextArea']);
    expect(labels(group)).toContain('In your own words. It is recorded with the change.');
    // Its proposal is never filled in.
    expect(fillEmpty({}, (proposalOf([{ name: reason.name, label: reason.label, value: 'w', valueLabel: 'w' }]) as { status: 'ready'; result: { proposals: ProposalView[] } }).result.proposals[0], unblind.inputs)).toEqual({});
  });

  it('is a text area whatever the input’s kind, as Requery’s one-line reason is', async () => {
    const g = withSeed();
    const requery = await g.compose(ben, 'Q-01', ls('Requery'));
    const view = buildComposeView(requery, { status: 'incomplete' });
    expect(nodesOf(groupOf(view.root, requery.inputs[0].label)).some((n) => n.component === 'TextArea')).toBe(true);
  });

  it('shows a suggested wording under the field, marked, with Use this to put it in the field', async () => {
    const g = withSeed();
    const unblind = await g.compose(chloe, 'PT-01', ls('UnblindPatient'));
    const reason = unblind.inputs.find((i) => i.reason)!;
    const wording = 'A serious unexpected reaction needs the treatment known to manage it.';
    const proposal = proposalOf([{ name: reason.name, label: reason.label, value: wording, valueLabel: wording }], { model: 'a-model' });
    const view = buildComposeView(unblind, { status: 'incomplete' }, false, false, proposal);
    expect(validateView(view).errors).toEqual([]);
    const group = groupOf(view.root, reason.label);
    const text = labels(group);
    expect(text).toContain('Suggested by AI');
    expect(text).toContain(wording);
    expect(nodesOf(group).find((n) => n.props?.label === 'Use this')?.fills).toEqual({ field: reason.name, value: wording });
    expect(nodesOf(group).find((n) => n.component === 'Tooltip')?.props?.content).toBe('Suggested by a-model');
    // The Proposed group lists only what it pre-fills: here, nothing.
    expect(proposedSection(proposal, unblind.inputs)).toBeUndefined();
  });
});

describe('Recommendation', () => {
  it('shows a proposal for the person’s judgment under its field, with the reasoning, and never chooses it', async () => {
    const g = withSeed();
    const triage = await g.compose(chloe, 'SC-004', ls('Triage'));
    const seriousness = triage.inputs.find((i) => i.name === 'seriousness')!;
    const serious = seriousness.choices!.find((c) => c.label === 'serious')!;
    const proposal = proposalOf([{ name: 'seriousness', label: seriousness.label, value: serious.value, valueLabel: serious.label }]);
    expect(fillEmpty({}, (proposal as { status: 'ready'; result: { proposals: ProposalView[] } }).result.proposals[0], triage.inputs)).toEqual({});
    const view = buildComposeView(triage, { status: 'incomplete' }, false, false, proposal, {});
    expect(validateView(view).errors).toEqual([]);
    const text = labels(groupOf(view.root, seriousness.label));
    expect(text).toContain('Suggested by Case assessment');
    expect(text).toContain('Recommended: serious');
    expect(text).toContain('The narrative reports hospitalisation, and the reference safety information does not list the event.');
    expect(labels(groupOf(view.root, 'Expectedness')).some((l) => l.startsWith('Recommended'))).toBe(false);
    expect(proposedSection(proposal, triage.inputs)).toBeUndefined();
  });

  it('leaves the Proposed group and pre-filling as they were for any other input', async () => {
    const g = withSeed();
    const simulate = await g.compose(marcus, 'SSC-1', ls('RunTrialSimulation'));
    const proposal: ProposalState = { status: 'ready', result: await g.propose(marcus, ['SSC-1'], ls('RunTrialSimulation')) };
    const lead = (proposal as { status: 'ready'; result: { proposals: ProposalView[] } }).result.proposals[0];
    expect(Object.keys(fillEmpty({}, lead, simulate.inputs)).length).toBe(lead.values.length);
    expect(labels(buildStartView(simulate, { status: 'incomplete' }, undefined, false, false, proposal).root)).toContain('Proposed by Simulation assumptions');
  });
});

describe('Needs you in a dialog whose method cannot run', () => {
  it('follows each of the gateway’s reasons with what clears it, where the ontology says', async () => {
    const g = withSeed();
    const requery = await g.compose(ben, 'Q-01', ls('Requery'));
    const needs = (await g.methods(ben, 'Q-01')).find((m) => m.method === ls('Requery'))!.needs!;
    const reasons = [...needs.map((n) => n.reason), 'Another reason, which nothing clears'];
    const view = buildComposeView(requery, { status: 'refused', reasons, needs });
    expect(validateView(view).errors).toEqual([]);
    const alert = nodesOf(view.root).find((n) => n.component === 'Alert' && n.props?.title === 'Re-query cannot run')!;
    expect(labels(alert)).toEqual(['The query has not been answered', 'What clears it: Answer query', 'Another reason, which nothing clears']);
    // Before the gateway says what clears them, the reasons stand alone.
    expect(labels(needsYouAlert(requery, reasons))).toEqual(reasons);
  });
});
