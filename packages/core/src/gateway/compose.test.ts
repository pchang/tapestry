// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { GatewayError } from './gateway';
import { withSeed } from '../test/lifeSciences';

vi.setConfig({ testTimeout: 20_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const lst = (n: string) => `${NS.lst}${n}`;
const chloe = { person: `${NS.d}person-chloe` };
const elena = { person: `${NS.d}person-elena` };

describe('Compose a method (spec 3.4 and 5.4)', () => {
  const gateway = withSeed();

  it('offers a scheme’s values for a choice, in the scheme’s order', async () => {
    const triage = await gateway.compose(chloe, 'SC-004', ls('Triage'));
    expect(triage).toMatchObject({ label: 'Triage', archetype: { label: 'Fill in' }, object: { identifier: 'SC-004' } });
    expect(triage.inputs.map((i) => [i.name, i.kind, i.choices?.map((c) => c.label).sort()])).toEqual([
      ['seriousness', 'choice', ['non-serious', 'serious']],
      ['expectedness', 'choice', ['expected', 'unexpected']],
    ]);
  });

  it('gives the method’s steps by rule, each a problem class, through the gateway (platform spec 5.4, Recognizing a class)', async () => {
    const triage = await gateway.compose(chloe, 'SC-004', ls('Triage'));
    expect(triage.steps.map((s) => s.label)).toEqual(['Missing facts', 'Go-ahead']);
    const review = await gateway.compose(chloe, 'SUB-1', ls('SendForReview'));
    expect(review.steps).toEqual([{ problemClass: `${NS.p}HandingOver`, label: 'Handing over' }]);
    const options = await gateway.methods(chloe, 'SC-004');
    expect(options.find((o) => o.method === ls('Triage'))?.steps?.map((s) => s.label)).toEqual(['Missing facts', 'Go-ahead']);
  });

  it('narrows a choice by the input’s shape: causality without unassessed', async () => {
    const assess = await gateway.compose(chloe, 'SC-002', ls('Assess'));
    expect(assess.inputs[0].choices?.map((c) => c.label)).toEqual(['unrelated', 'possible', 'probable']);
  });

  it('offers the people who may act, defaulting to the principal', async () => {
    const review = await gateway.compose(chloe, 'SUB-1', ls('SendForReview'));
    expect(review.inputs[0]).toMatchObject({ kind: 'person', default: chloe.person });
    expect(review.inputs[0].choices?.map((c) => c.label)).toEqual(['Chloé Martin', 'Dev Raman']);
  });

  it('marks an input about each object, such as a note to safety, and leaves choices shared (spec 5.4)', async () => {
    const ben = { person: `${NS.d}person-ben` };
    const report = await gateway.compose(ben, 'AE-003', ls('ReportToSafety'));
    expect(report).toMatchObject({ archetype: { label: 'Fill in' }, inputs: [{ name: 'note', label: 'Note to safety', kind: 'text', perObject: true }] });
    const triage = await gateway.compose(chloe, 'SC-004', ls('Triage'));
    expect(triage.inputs.every((i) => !i.perObject)).toBe(true);
  });

  it('marks an input that is the person’s judgment or their reason, and no other (spec 5.4, the floor)', async () => {
    const triage = await gateway.compose(chloe, 'SC-004', ls('Triage'));
    expect(triage.inputs.map((i) => [i.name, i.judgment, i.reason])).toEqual([
      ['seriousness', true, undefined],
      ['expectedness', true, undefined],
    ]);
    const requery = await gateway.compose({ person: `${NS.d}person-ben` }, 'Q-01', ls('Requery'));
    expect(requery.inputs.map((i) => [i.name, i.judgment, i.reason])).toEqual([['reason', undefined, true]]);
    const review = await gateway.compose(chloe, 'SUB-1', ls('SendForReview'));
    expect(review.inputs.every((i) => !i.judgment && !i.reason)).toBe(true);
  });

  it('describes a method with no inputs as Confirm', async () => {
    expect(await gateway.compose(chloe, 'SIG-1', ls('EvaluateSignal'))).toMatchObject({ archetype: { label: 'Confirm' }, inputs: [] });
  });

  it('offers only the objects that qualify, such as cases that are not closed', async () => {
    const fresh = withSeed();
    await fresh.commit(chloe, 'SC-001', ls('CloseCase'));
    const flag = await fresh.compose(chloe, 'SC-003', ls('FlagDuplicate'));
    expect(flag).toMatchObject({ archetype: { label: 'Compare and decide' } });
    // Each by its identifier, then its title.
    expect(flag.inputs[0].choices?.map((c) => c.label.split(' · ')[0])).toEqual(['SC-002', 'SC-004', 'SC-005', 'SC-006']);
    expect(flag.inputs[0].choices?.[0].label).toMatch(/^SC-002 · .+/);
  });

  it('refuses a method the role may not run', async () => {
    await expect(gateway.compose(elena, 'SC-004', ls('Triage'))).rejects.toBeInstanceOf(GatewayError);
  });
});

describe('Preview a method (spec 3.4)', () => {
  it('returns what would change, and saves nothing', async () => {
    const gateway = withSeed();
    const preview = await gateway.preview(chloe, 'SC-004', ls('Triage'), {
      seriousness: lst('SafetyCaseSeriousness-serious'),
      expectedness: lst('SafetyCaseExpectedness-unexpected'),
    });
    expect(preview.changes).toContainEqual(expect.objectContaining({ subject: `${NS.d}SC-004`, property: ls('safetyCaseWorkflow'), oldValue: lst('SafetyCaseWorkflow-received'), newValue: lst('SafetyCaseWorkflow-triaged'), subjectLabel: 'SC-004', propertyLabel: 'Workflow', oldLabel: 'received', newLabel: 'triaged' }));
    expect(preview.changes).toContainEqual(expect.objectContaining({ subject: `${NS.d}SC-004`, propertyLabel: 'Seriousness', newLabel: 'serious' }));
    expect(gateway.read(chloe, 'SC-004').state.Workflow).toBe('received');
    expect(gateway.commits()).toEqual([]);
  });

  it('returns the reasons a commit would fail', async () => {
    const gateway = withSeed();
    await expect(gateway.preview(chloe, 'SC-004', ls('Triage'), {})).rejects.toMatchObject({ reasons: ['Seriousness is required', 'Expectedness is required'] });
  });

  it('names the work a commit would record as pending, in words', async () => {
    const gateway = withSeed();
    await gateway.commit(chloe, 'SC-005', ls('FlagDuplicate'), { candidateCase: `${NS.d}SC-002` });
    const preview = await gateway.preview(chloe, 'SC-005', ls('MergeDuplicate'), { targetCase: `${NS.d}SC-002` });
    expect(preview.pendingDescriptions).toEqual(["Moves this case's information into the target case and links them."]);
    expect(preview.changes).toContainEqual(expect.objectContaining({ subjectLabel: 'SC-005', propertyLabel: 'Workflow', newLabel: 'closed' }));
  });

  it('shows new objects a commit would create', async () => {
    const preview = await withSeed().preview(elena, 'QE-1', ls('StartInvestigation'), { investigator: elena.person });
    expect(preview.created).toEqual([]);
    const ben = { person: `${NS.d}person-ben` };
    expect((await withSeed().preview(ben, 'AE-003', ls('ReportToSafety'), { note: 'Seen at the week 4 visit.' })).created).toEqual([`${NS.d}SafetyCase-27`]);
  });
});

describe('Needs you: what clears a blocked method (platform spec 5.4, Preconditions are a step)', () => {
  const ben = { person: `${NS.d}person-ben` };
  const gateway = withSeed();
  const needsOf = async (principal: { person: string }, id: string, method: string) =>
    (await gateway.methods(principal, id)).find((m) => m.method === ls(method))?.needs;

  it('pairs a reason asking the object for a state with the methods whose effect sets it', async () => {
    expect(await needsOf(ben, 'Q-01', 'Requery')).toEqual([{ reason: 'The query has not been answered', clearedBy: [{ method: ls('AnswerQuery'), label: 'Answer query' }] }]);
    expect(await needsOf(chloe, 'SUB-1', 'Submit')).toEqual([{ reason: 'The submission is not in review', clearedBy: [{ method: ls('SendForReview'), label: 'Send for review' }] }]);
  });

  it('gives a rule over other objects its reason alone, and an available method no needs', async () => {
    const lock = await needsOf(ben, 'ST-01', 'LockStudy');
    expect(lock?.map((n) => n.reason)).toContain('The study is not closed');
    expect(lock?.every((n) => n.clearedBy.length === 0)).toBe(true);
    expect(await needsOf(chloe, 'SC-004', 'Triage')).toBeUndefined();
  });

  it('leaves out a reason that is not a precondition, such as the role', async () => {
    const answer = (await gateway.methods(ben, 'Q-01')).find((m) => m.method === ls('AnswerQuery'))!;
    expect(answer.blocks).toContain('Your role cannot run this method');
    expect(answer.needs ?? []).toEqual([]);
  });
});
