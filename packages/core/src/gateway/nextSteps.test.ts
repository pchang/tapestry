// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { GatewayError, type Gateway, type NextStepsResult } from './gateway';
import { NEXT_STEPS_TOOL, parseNextSteps, type NextStepModel, type NextStepRequest } from './nextSteps';

// Next steps (platform spec 5.4, Next steps) and J14 (domain spec 10).
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const lst = (n: string) => `${NS.lst}${n}`;
const chloe = { person: `${NS.d}person-chloe` };
const ben = { person: `${NS.d}person-ben` };

async function reasons(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return `${error.status} ${error.reasons.join(' ')}`;
    throw error;
  }
  return '';
}

const steps = (r: NextStepsResult) => r.steps.map((s) => [s.label, s.object.identifier, s.why]);
const triage = (g: Gateway, id = 'SC-004', seriousness = 'serious', expectedness = 'unexpected') =>
  g.commit(chloe, id, ls('Triage'), { seriousness: lst(`SafetyCaseSeriousness-${seriousness}`), expectedness: lst(`SafetyCaseExpectedness-${expectedness}`) });

describe('J14: next steps through a safety case, without a model', () => {
  it('offers each step the one before opened, says why, and nothing once the work is someone else’s', async () => {
    const g = withSeed();
    // 1. Triage opens Assess on the same case.
    const triaged = await triage(g);
    const afterTriage = await g.nextSteps(chloe, [triaged.commit]);
    expect(afterTriage.chosenBy).toBe('ontology');
    expect(steps(afterTriage)).toEqual([['Assess', 'SC-004', 'Workflow is now triaged']]);
    expect(afterTriage.steps[0]).toMatchObject({ method: ls('Assess'), archetype: { label: 'Fill in' } });

    // 2. Assess opens Prepare expedited report: assessed, serious, unexpected, probable, and nothing reports it yet.
    const assessed = await g.commit(chloe, 'SC-004', ls('Assess'), { causality: lst('SafetyCaseCausality-probable') });
    expect(steps(await g.nextSteps(chloe, [assessed.commit]))).toEqual([['Prepare expedited report', 'SC-004', 'Workflow is now assessed']]);

    // 3. Preparing it creates the submission; sending it for review is offered on the new object.
    const prepared = await g.commit(chloe, 'SC-004', ls('PrepareExpeditedReport'));
    const submission = g.read(chloe, prepared.created[0]).identifier;
    const afterPrepare = await g.nextSteps(chloe, [prepared.commit]);
    expect(steps(afterPrepare)).toEqual([['Send for review', submission, `${submission} was just created`]]);
    // Nothing is handed on yet: each step so far was Chloé’s own.
    expect(afterPrepare.handedOn).toEqual([]);

    // 4. Once it is in review, approving it is someone else’s work: nothing is offered to Chloé, and Handed on says it is
    // with Dev Raman, the reviewer she named, and why it is not hers (rule 5).
    const sent = await g.commit(chloe, submission, ls('SendForReview'), { reviewer: `${NS.d}person-dev` });
    const afterSend = await g.nextSteps(chloe, [sent.commit]);
    expect(steps(afterSend)).toEqual([]);
    expect(afterSend.handedOn).toEqual([
      {
        object: expect.objectContaining({ identifier: submission }),
        method: ls('Submit'),
        label: 'Submit',
        people: [{ name: 'Dev Raman', namedAs: 'reviewer' }],
        roles: [],
        why: 'Prepared by you, so someone else must submit it',
      },
    ]);
  });

  it('never offers what the change did not open, such as work already waiting on a linked signal', async () => {
    const g = withSeed();
    const triaged = await triage(g);
    // SC-004 is linked to SIG-1, whose Evaluate signal was available before the triage: it is To do's, not a next step.
    expect((await g.methods(chloe, 'SIG-1')).find((m) => m.label === 'Evaluate signal')?.available).toBe(true);
    expect((await g.nextSteps(chloe, [triaged.commit])).steps.map((s) => s.object.identifier)).not.toContain('SIG-1');
  });

  it('offers nothing a precondition rules out: a non-serious, expected case needs no expedited report', async () => {
    const g = withSeed();
    await triage(g, 'SC-004', 'nonSerious', 'expected');
    const assessed = await g.commit(chloe, 'SC-004', ls('Assess'), { causality: lst('SafetyCaseCausality-possible') });
    const labels = (await g.nextSteps(chloe, [assessed.commit])).steps.map((s) => s.label);
    expect(labels).not.toContain('Prepare expedited report');
    expect(labels).toEqual(['Close case']);
  });

  it('follows a batch of commits together, in To do order', async () => {
    const g = withSeed();
    const commits = [(await triage(g, 'SC-005')).commit, (await triage(g, 'SC-004')).commit];
    expect(steps(await g.nextSteps(chloe, commits)).map(([label, id]) => [label, id])).toEqual([
      ['Assess', 'SC-004'],
      ['Assess', 'SC-005'],
    ]);
  });

  it('follows only the principal’s own commits', async () => {
    const g = withSeed();
    const triaged = await triage(g);
    expect(await reasons(g.nextSteps(ben, [triaged.commit]))).toBe(`404 No commit ${triaged.commit} of yours`);
    expect(await reasons(g.nextSteps(chloe, ['999']))).toBe('404 No commit 999 of yours');
    // A commit may be named by its number alone.
    expect(steps(await g.nextSteps(chloe, [triaged.commit.split('/').pop()!]))).toEqual([['Assess', 'SC-004', 'Workflow is now triaged']]);
  });

  it('is a read: nothing is committed', async () => {
    const g = withSeed();
    const triaged = await triage(g);
    const before = g.commits().length;
    await g.nextSteps(chloe, [triaged.commit]);
    expect(g.commits().length).toBe(before);
  });
});

/** A model that reads through the gateway's tools and chooses as told, so the gateway's checks are what is tested. */
function fakeModel(choose: (request: NextStepRequest) => Promise<{ identifier: string; method: string; why: string }[]>): NextStepModel & { requests: NextStepRequest[] } {
  const requests: NextStepRequest[] = [];
  return {
    model: 'fake-model-1',
    requests,
    async choose(request) {
      requests.push(request);
      return { steps: await choose(request), model: 'fake-model-1' };
    },
  };
}

/** Chloé prepares a report on SC-004 and sends it for review to someone; returns that commit. */
async function sendForReview(g: Gateway, reviewer: string) {
  await triage(g);
  await g.commit(chloe, 'SC-004', ls('Assess'), { causality: lst('SafetyCaseCausality-probable') });
  const prepared = await g.commit(chloe, 'SC-004', ls('PrepareExpeditedReport'));
  return g.commit(chloe, g.read(chloe, prepared.created[0]).identifier, ls('SendForReview'), { reviewer: `${NS.d}${reviewer}` });
}

describe('Handed on', () => {
  it('names the roles that may do the work when the change named nobody who may', async () => {
    const g = withSeed();
    // Ben, a Clinical Data Manager, may not submit: the roles that may are named instead.
    const sent = await sendForReview(g, 'person-ben');
    const [handed] = (await g.nextSteps(chloe, [sent.commit])).handedOn;
    expect(handed).toMatchObject({ label: 'Submit', people: [], roles: ['Drug Safety Physician'], why: 'Prepared by you, so someone else must submit it' });
    expect(handed.nobody).toBeUndefined();
  });

  it('says plainly when nobody holds a role that may do the work', async () => {
    // Dev’s holding has ended, so nobody but Chloé, who prepared it, is a Drug Safety Physician.
    const g = withSeed([`<${NS.d}Holding-4> <${NS.p}heldUntil> "2026-01-06"^^<http://www.w3.org/2001/XMLSchema#date> .`]);
    const sent = await sendForReview(g, 'person-dev');
    expect((await g.nextSteps(chloe, [sent.commit])).handedOn).toEqual([
      expect.objectContaining({ label: 'Submit', people: [], roles: [], nobody: true, why: 'Prepared by you, so someone else must submit it' }),
    ]);
  });
});

describe('J15: adding to a new patient', () => {
  it('offers Add Visit inside a new patient, and nothing that comes only through methods', async () => {
    const g = withSeed();
    const sam = { person: `${NS.d}person-sam` };
    const site = g.createForm(sam, ls('Patient'), `${NS.d}ST-01`).fields.find((f) => f.label === 'Site')!;
    const created = await g.create(sam, ls('Patient'), { [site.name]: site.choices![0].value }, `${NS.d}ST-01`);
    const patient = g.read(sam, created.created[0]).identifier;
    const result = await g.nextSteps(sam, [created.commit]);
    // The task the new patient opened first, then the Adds it opened, in the order of its ends.
    expect(steps(result)).toEqual([
      ['Consent', patient, `${patient} was just created`],
      ['Add Visit', patient, `${patient} was just created`],
    ]);
    expect(result.steps[1]).toMatchObject({ method: `${NS.p}Create`, archetype: { label: 'Fill in' }, adds: { type: ls('Visit'), typeLabel: 'Visit' } });
    // Data records, adverse events and data queries are contained too, but come only through methods.
    expect(result.steps.map((s) => s.label)).not.toEqual(expect.arrayContaining(['Add Data Record', 'Add Adverse Event']));
    // The study it was added to already held patients, so adding another is not opened by the change.
    expect(result.steps.map((s) => s.label)).not.toContain('Add Patient');
    expect(result.handedOn).toEqual([]);
  });
});

describe('next steps chosen by a connected model', () => {
  it('is told the change, the candidates and which the change opened, and may reach further, but every step is checked', async () => {
    const model = fakeModel(async (request) => {
      // It reads further along the graph, as the principal: the product the case concerns.
      await request.toolbox.run('read_object', { identifier: 'P-101' });
      return [
        { identifier: 'P-101', method: 'Run signal detection', why: 'Two liver injury reports in a week warrant looking across the product.' },
        { identifier: 'SC-004', method: 'Submit', why: 'Not a method on a case.' },
        { identifier: 'SC-999', method: 'Assess', why: 'No such case.' },
        { identifier: 'SC-005', method: 'Assess', why: 'Never read, so never offered.' },
        { identifier: 'SC-004', method: 'assess', why: 'Serious and unexpected: causality decides whether it is reported within 15 days.' },
        { identifier: 'SC-004', method: 'Assess', why: 'The same step twice.' },
        { identifier: 'SIG-1', method: 'Evaluate signal', why: 'It aggregates this case.' },
        { identifier: 'SIG-1', method: 'Refute signal', why: 'Fourth: there are at most three.' },
      ];
    });
    const g = withSeed([], { nextStepModel: model });
    const triaged = await triage(g);
    const result = await g.nextSteps(chloe, [triaged.commit]);
    expect(result).toMatchObject({ chosenBy: 'model', model: 'fake-model-1' });
    expect(steps(result)).toEqual([
      ['Run signal detection', 'P-101', 'Two liver injury reports in a week warrant looking across the product.'],
      ['Assess', 'SC-004', 'Serious and unexpected: causality decides whether it is reported within 15 days.'],
      ['Evaluate signal', 'SIG-1', 'It aggregates this case.'],
    ]);

    const [request] = model.requests;
    expect(request.change).toContain('Triage on SC-004:');
    expect(request.change).toContain('SC-004 Seriousness: none -> serious');
    expect(request.change).toContain('SC-004 Workflow: received -> triaged');
    expect(request.toolbox.tools.map((t) => t.name)).toEqual(['find_objects', 'read_object', 'count_objects', 'methods_for', NEXT_STEPS_TOOL.name]);
    const assess = request.candidates.find((c) => c.method === 'Assess' && c.identifier === 'SC-004');
    expect(assess).toMatchObject({ type: 'Safety Case', relation: 'Workflow is now triaged', opened: true, onDemand: false });
    expect(request.candidates.find((c) => c.method === 'Evaluate signal')).toMatchObject({ identifier: 'SIG-1', relation: 'Linked to SC-004, whose workflow is now triaged', opened: false });
    expect(request.context).toContain('The person asking: Chloé Martin');
    expect(request.context).toContain('What the types involved are for:');
  });

  it('offers what the change opened in To do order when the model fails, and says so', async () => {
    const g = withSeed([], { nextStepModel: fakeModel(async () => Promise.reject(new Error('overloaded'))) });
    const triaged = await triage(g);
    const result = await g.nextSteps(chloe, [triaged.commit]);
    expect(result).toMatchObject({ chosenBy: 'ontology', reason: 'The model could not choose next steps, so they come in To do order.' });
    expect(steps(result)).toEqual([['Assess', 'SC-004', 'Workflow is now triaged']]);
  });

  it('may choose none', async () => {
    const g = withSeed([], { nextStepModel: fakeModel(async () => []) });
    const triaged = await triage(g);
    expect(await g.nextSteps(chloe, [triaged.commit])).toEqual({ steps: [], handedOn: [], chosenBy: 'model', model: 'fake-model-1' });
  });

  it('may choose an Add, checked like any step, and is told about the Adds among the candidates', async () => {
    const model = fakeModel(async () => [
      { identifier: 'ST-01', method: 'add patient', why: 'Another patient is ready to enroll.' },
      { identifier: 'ST-01', method: 'Add Compound', why: 'Not something Sam may add.' },
    ]);
    const g = withSeed([], { nextStepModel: model });
    const sam = { person: `${NS.d}person-sam` };
    const site = g.createForm(sam, ls('Patient'), `${NS.d}ST-01`).fields.find((f) => f.label === 'Site')!;
    const created = await g.create(sam, ls('Patient'), { [site.name]: site.choices![0].value }, `${NS.d}ST-01`);
    const result = await g.nextSteps(sam, [created.commit]);
    expect(steps(result)).toEqual([['Add Patient', 'ST-01', 'Another patient is ready to enroll.']]);
    expect(result.steps[0].adds).toEqual({ type: ls('Patient'), typeLabel: 'Patient' });
    const brief = model.requests[0].candidates.filter((c) => c.method.startsWith('Add '));
    expect(brief.find((c) => c.method === 'Add Visit')).toMatchObject({ opened: true, methodDescription: expect.stringContaining('Adds a new Visit inside') });
    expect(brief.find((c) => c.method === 'Add Patient' && c.identifier === 'ST-01')).toMatchObject({ opened: false });
  });
});

describe('the give_next_steps tool', () => {
  it('reads steps and refuses anything out of shape', () => {
    expect(parseNextSteps({ steps: [{ identifier: ' SC-004 ', method: 'Assess', why: ' Next. ' }] })).toEqual({ steps: [{ identifier: 'SC-004', method: 'Assess', why: 'Next.' }] });
    expect(() => parseNextSteps({})).toThrow('The next steps are not a list');
    expect(() => parseNextSteps({ steps: [{ identifier: 'SC-004', method: 'Assess', why: '' }] })).toThrow('A next step does not say why');
    expect(() => parseNextSteps({ steps: [{ identifier: 'SC-004' }] })).toThrow('A next step has no object or method');
  });
});
