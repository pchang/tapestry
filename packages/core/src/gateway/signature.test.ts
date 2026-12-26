// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { namedNode } from 'oxigraph';
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { openGateway, withSeed } from '../test/lifeSciences';

// Electronic signatures (platform spec 3.4). Each test commits a few methods.
// Each test opens gateways of its own, some twice over a journal.
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const chloe = { person: `${NS.d}person-chloe` };
const dev = { person: `${NS.d}person-dev` };

/** SUB-1, prepared by Chloé, sent for review so it can be submitted. */
async function inReview(options: Parameters<typeof withSeed>[1] = { developmentSignatures: true }) {
  const gateway = withSeed([], options);
  await gateway.commit(chloe, 'SUB-1', ls('SendForReview'), { reviewer: dev.person });
  return gateway;
}

describe('electronic signatures', () => {
  it('asks the signer to agree to the meaning, and fixes the person input to the signer', async () => {
    const submit = await (await inReview()).compose(dev, 'SUB-1', ls('Submit'));
    expect(submit.archetype.label).toBe('Review and sign');
    expect(submit.signature).toEqual({
      signer: dev.person,
      signerName: 'Dev Raman',
      meaning: 'Approval: I approve this report for submission to the regulatory authority.',
      statement: 'Approval: I approve this report for submission to the regulatory authority.',
      practice: { practice: `${NS.p}Notary`, label: 'Notary', version: `${NS.p}Notary-1.0`, number: '1.0', pinned: false },
      development: true,
    });
    expect(submit.inputs[0]).toMatchObject({ name: 'approver', kind: 'person', default: dev.person, choices: [{ value: dev.person, label: 'Dev Raman' }] });
  });

  it('records the signature with the commit: signer, time, meaning, statement and practice', async () => {
    const gateway = await inReview({ developmentSignatures: true, now: () => new Date('2027-01-11T09:30:00Z') });
    const result = await gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: '  dev   raman ' });
    expect(result.signature).toEqual({ signerName: 'Dev Raman', signedAt: '2027-01-11T09:30:00.000Z', meaning: expect.stringMatching(/^Approval:/), statement: result.signature!.meaning, practice: expect.objectContaining({ number: '1.0' }), development: true });
    const store = (gateway as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
    const recorded = select(store, `SELECT ?by ?at ?dev ?said ?under WHERE { GRAPH <${result.commit}> { <${result.commit}> p:signature ?s ; p:ranUnder ?under . ?s p:statement ?said ; p:signedBy ?by ; p:signedAt ?at ; p:isDevelopmentSignature ?dev } }`);
    expect(recorded).toEqual([{ by: dev.person, at: '2027-01-11T09:30:00Z', dev: 'true', said: result.signature!.meaning, under: `${NS.p}Notary-1.0` }]);
  });

  it('refuses a commit without a signature, or with someone else’s name', async () => {
    const gateway = await inReview();
    await expect(gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person })).rejects.toMatchObject({ reasons: ['This method needs your signature.'] });
    await expect(gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: 'Chloé Martin' })).rejects.toMatchObject({ reasons: ['The typed name does not match your name.'] });
  });

  it('never lets anyone sign for someone else', async () => {
    const gateway = await inReview();
    await expect(gateway.preview(dev, 'SUB-1', ls('Submit'), { approver: chloe.person })).rejects.toMatchObject({
      reasons: expect.arrayContaining(['Approver must be you: nobody signs for someone else']),
    });
  });

  it('still applies rule 5: the preparer cannot approve, even signing as themselves', async () => {
    await expect((await inReview()).preview(chloe, 'SUB-1', ls('Submit'), { approver: chloe.person })).rejects.toMatchObject({
      reasons: ['Prepared by you, so someone else must submit it'],
    });
  });

  it('refuses to sign outside development mode, until an identity provider exists', async () => {
    const gateway = await inReview({});
    await expect(gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: 'Dev Raman' })).rejects.toMatchObject({
      reasons: ['Signing needs an identity provider, and none is connected yet.'],
    });
  });

  it('keeps the signature in the journal across a restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pablo-sign-'));
    try {
      const journal = join(dir, 'journal.jsonl');
      const gateway = openGateway(journal, { developmentSignatures: true });
      await gateway.commit(chloe, 'SUB-1', ls('SendForReview'), { reviewer: dev.person });
      await gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: 'Dev Raman' });
      expect(readFileSync(journal, 'utf8')).toContain('isDevelopmentSignature');
      expect(openGateway(journal, { developmentSignatures: true }).read(dev, 'SUB-1').state.Status).toBe('submitted');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// The notary practice (platform spec 3.3).
describe('signing under a practice', () => {
  const PREFIX = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix rdfs: <${NS.rdfs}> . @prefix xsd: <${NS.xsd}> .\n`;
  const ours = `${PREFIX}
    ls:Ours a p:Practice ; rdfs:label "Our notary" ; rdfs:comment "Signing here." ; p:adaptsPractice p:Notary ; p:servesClass p:Vouching, p:PointOfNoReturn ; p:whenSigned true .
    ls:Ours-1.0 a p:PracticeVersion ; p:versionOfPractice ls:Ours ; p:practiceVersion "1.0" ; p:owner ls:QualityLead ; p:approvedOn "2026-12-26"^^xsd:date ; p:guidance "Help them decide." ; p:wording ls:Ours-approval .
    ls:Ours-approval a p:StatementWording ; p:forMeaning "Approval" ; p:wordingText "I have read this report and I approve it." .
    ls:Submit p:usesPractice ls:Ours .`;

  it('records the statement the variant words beside the meaning, never in its place', async () => {
    const gateway = withSeed([ours], { developmentSignatures: true });
    await gateway.commit(chloe, 'SUB-1', ls('SendForReview'), { reviewer: dev.person });
    const result = await gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: 'Dev Raman' });
    expect(result.signature).toMatchObject({ meaning: expect.stringMatching(/^Approval:/), statement: 'I have read this report and I approve it.', practice: { label: 'Our notary' } });
  });

  it('blocks the method, and never signs on the floor alone, while no version is approved', async () => {
    const gateway = await inReview({ developmentSignatures: true, now: () => new Date('2026-12-25T10:00:00Z') });
    const reasons = ['The signing practice Notary has no approved version yet, so this cannot be signed'];
    expect((await gateway.methods(dev, 'SUB-1')).find((m) => m.label === 'Submit')).toMatchObject({ available: false, blocks: reasons });
    await expect(gateway.compose(dev, 'SUB-1', ls('Submit'))).rejects.toMatchObject({ reasons });
    await expect(gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: 'Dev Raman' })).rejects.toMatchObject({ reasons });
  });

  it('does not open a world whose practice asks for what the platform cannot run', () => {
    expect(() => withSeed([`${PREFIX} p:Notary-1.0 p:signers 2 .`])).toThrow('Notary 1.0 declares signers, which the platform does not run');
  });

  it('signs on the floor alone, recording no practice, where the world names none', async () => {
    const gateway = withSeed([], { developmentSignatures: true });
    const store = (gateway as unknown as { graph: { store: { match: (...a: unknown[]) => unknown[]; delete: (q: unknown) => void } } }).graph.store;
    for (const q of store.match(null, namedNode(`${NS.p}usesPractice`), null)) store.delete(q);
    await gateway.commit(chloe, 'SUB-1', ls('SendForReview'), { reviewer: dev.person });
    const result = await gateway.commit(dev, 'SUB-1', ls('Submit'), { approver: dev.person }, { typedName: 'Dev Raman' });
    expect(result.signature).not.toHaveProperty('practice');
    expect(result.signature!.statement).toBe(result.signature!.meaning);
  });
});

it('never lets an agent sign', async () => {
  // No role lets the CRO agent run a signed method, so give it one for this test only.
  const extra = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . ls:ExternalCROAgent p:mayRun ls:Submit ; p:mayAccess ls:Submission .`;
  const gateway = withSeed([extra], { developmentSignatures: true });
  await gateway.commit(chloe, 'SUB-1', ls('SendForReview'), { reviewer: dev.person });
  const agent = { person: `${NS.d}agent-northbridge` };
  await expect(gateway.commit({ ...agent, reason: 'Submitting' }, 'SUB-1', ls('Submit'), { approver: agent.person }, { typedName: 'Northbridge query agent' })).rejects.toMatchObject({
    reasons: ['Only a person can sign. Agents never sign.'],
  });
  await expect(gateway.compose(agent, 'SUB-1', ls('Submit'))).rejects.toMatchObject({ reasons: ['Only a person can sign. Agents never sign.'] });
});
