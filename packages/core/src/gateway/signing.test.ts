// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { openGateway, withSeed } from '../test/lifeSciences';
import type { Gateway, Principal } from './gateway';
import { fingerprintOf, signingRequest } from './signing';

// Several signers make one commit (platform spec 3.3, The notary practice), on the life sciences template's Approve
// protocol (domain spec 6): the person who runs it, then a Clinical Scientist. Each test makes several validated commits.
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const p = (n: string) => `${NS.p}${n}`;
const as = (n: string) => ({ person: `${NS.d}person-${n}` });
const [ben, nadia, rosa, chloe] = ['ben', 'nadia', 'rosa', 'chloe'].map(as);
const REQUEST = 'SigningRequest-1';
const PREFIX = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix d: <${NS.d}> . @prefix rdfs: <${NS.rdfs}> . @prefix xsd: <${NS.xsd}> .\n`;

/** Protocols held as personal data, which only the roles here may then read; the domain's other roles lose what they may do with one. */
const PERSONAL = `ls:Protocol p:holdsPersonalData true . ${['ClinicalDataManager', 'ClinicalScientist', 'MedicalWriter', 'Biostatistician', 'ClinicalOperationsLead', 'PortfolioStrategist', 'ProgramLeader'].map((r) => `ls:${r} p:mayAccess ls:Protocol .`).join(' ')}`;

const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
const reasons = (x: Promise<unknown>) => x.then(() => [], (e: { reasons: string[] }) => e.reasons);
const sign = (g: Gateway, who: Principal, typedName: string) => g.commit(who, REQUEST, p('SignRequest'), {}, { typedName });

/** PROT-3 in review and signed by Ben, so it waits for a Clinical Scientist. The clock is the test's to move. */
async function waiting(extra: string[] = []) {
  const clock = { now: new Date('2027-01-11T09:00:00Z') };
  const g = withSeed(extra.map((x) => PREFIX + x), { developmentSignatures: true, now: () => clock.now });
  await g.commit(ben, 'PROT-3', ls('SendProtocolForReview'));
  const first = await g.commit(ben, 'PROT-3', ls('ApproveProtocol'), {}, { typedName: 'Ben Okafor' });
  return { g, first, clock };
}

describe('a change that several people sign', () => {
  it('tells the first signer who signs after, then waits as an object of its own, changing nothing', async () => {
    const { g, first } = await waiting();
    expect(first).toMatchObject({ awaiting: { identifier: REQUEST, roleLabel: 'Clinical Scientist' }, signature: { signerName: 'Ben Okafor', practice: { label: 'Protocol approval', number: '1.0' } }, changes: [], pending: [] });
    expect(g.read(ben, 'PROT-3').state.Status).toBe('in review');
    expect(g.read(ben, 'PROT-2').state.Status).toBe('approved');
    const request = g.read(ben, REQUEST);
    expect(request).toMatchObject({ title: 'Approve protocol on VELOCITY-2 protocol, version 3.0', state: { Status: 'waiting' }, properties: { 'started by': 'Ben Okafor' } });
    expect(request.signing).toEqual({
      on: expect.objectContaining({ identifier: 'PROT-3' }),
      practice: expect.objectContaining({ label: 'Protocol approval', number: '1.0' }),
      inputs: [],
      signers: [
        { meaning: 'Approval: I approve this protocol version for use in the study.', signerName: 'Ben Okafor', signedAt: '2027-01-11T09:00:00Z' },
        { meaning: 'Approval: I approve the scientific design of this protocol version.', roleLabel: 'Clinical Scientist' },
      ],
      waitingDays: 0,
    });
    // The first signature is bound to its own commit too, under the practice it ran under.
    expect(select(storeOf(g), `SELECT ?by ?under WHERE { GRAPH <${first.commit}> { <${first.commit}> p:signature/p:signedBy ?by ; p:ranUnder ?under } }`)).toEqual([{ by: ben.person, under: ls('ProtocolApproval-1.0') }]);
  });

  it('says before the first signature who signs after it', async () => {
    const g = withSeed([], { developmentSignatures: true, now: () => new Date('2027-01-11T09:00:00Z') });
    await g.commit(ben, 'PROT-3', ls('SendProtocolForReview'));
    expect((await g.compose(ben, 'PROT-3', ls('ApproveProtocol'))).signature?.signsAfter).toEqual([{ roleLabel: 'Clinical Scientist', meaning: 'Approval: I approve the scientific design of this protocol version.' }]);
  });

  it('is on the To do of whoever may sign next, and of nobody else', async () => {
    const { g } = await waiting();
    const has = async (who: Principal) => (await g.todo(who)).find((i) => i.object.identifier === REQUEST)?.tasks.map((t) => t.label);
    expect(await has(nadia)).toEqual(['Sign']);
    expect(await has(rosa)).toEqual(['Sign']);
    expect(await has(ben)).toBeUndefined();
    expect((await g.todo(ben)).flatMap((i) => (i.object.identifier === 'PROT-3' ? i.tasks.map((t) => t.label) : []))).not.toContain('Approve protocol');
  });

  it('blocks the method while it waits, naming the request and who it waits for', async () => {
    const { g } = await waiting();
    const blocks = ['Waiting in SigningRequest-1 for a Clinical Scientist to sign'];
    expect((await g.methods(ben, 'PROT-3')).find((m) => m.label === 'Approve protocol')).toMatchObject({ available: false, blocks });
    expect(await reasons(g.commit(ben, 'PROT-3', ls('ApproveProtocol'), {}, { typedName: 'Ben Okafor' }))).toEqual(blocks);
  });

  it('commits at the last signature as the first signer’s, with every signature bound to it', async () => {
    const { g, clock } = await waiting();
    clock.now = new Date('2027-01-13T10:00:00Z');
    const composed = await g.compose(nadia, REQUEST, p('SignRequest'));
    expect(composed.archetype.label).toBe('Review and sign');
    expect(composed.signature).toMatchObject({ signerName: 'Nadia Haddad', meaning: 'Approval: I approve the scientific design of this protocol version.', signedAlready: [{ signerName: 'Ben Okafor', signedAt: '2027-01-11T09:00:00Z' }] });
    expect(composed.signature?.signsAfter).toBeUndefined();
    const preview = await g.preview(nadia, REQUEST, p('SignRequest'));
    expect(preview.changes.map((c) => [c.subjectLabel, c.newLabel])).toEqual([['PROT-3', 'approved'], ['PROT-2', 'superseded']]);

    const done = await sign(g, nadia, 'Nadia Haddad');
    expect(done.changes).toEqual(preview.changes);
    expect(done.completed).toMatchObject({ identifier: REQUEST, objectIdentifier: 'PROT-3', signedBy: ['Ben Okafor', 'Nadia Haddad'] });
    expect(g.read(ben, 'PROT-3').state.Status).toBe('approved');
    expect(g.read(ben, 'PROT-3').lastChange).toMatchObject({ methodLabel: 'Approve protocol', personName: 'Ben Okafor' });
    expect(g.read(ben, REQUEST).state.Status).toBe('signed');
    const bound = select(storeOf(g), `SELECT ?by ?at ?print WHERE { GRAPH <${done.commit}> { <${done.commit}> p:completesSigning ?r ; p:ranUnder ls:ProtocolApproval-1.0 ; p:signature ?s . ?s p:signedBy ?by ; p:signedAt ?at ; p:signedFingerprint ?print } } ORDER BY ?at`);
    expect(bound.map((b) => [b.by, b.at])).toEqual([[ben.person, '2027-01-11T09:00:00Z'], [nadia.person, '2027-01-13T10:00:00Z']]);
    expect(bound[0].print).toMatch(/^[0-9a-f]{64}$/);
    expect(bound[1].print).toBe(bound[0].print);
    expect(g.notifications(ben)[0]).toMatchObject({ kind: 'done', title: 'Approve protocol signed by everyone', objectIdentifier: 'PROT-3' });
    expect(await reasons(sign(g, rosa, 'Rosa Ferreira'))).toEqual(['The signing request has already ended']);
  });

  it('is signed only by the role it waits for, in their own name', async () => {
    const { g } = await waiting();
    expect(await reasons(sign(g, ben, 'Ben Okafor'))).toEqual(['Your role cannot run this method']);
    expect(await reasons(g.commit(nadia, REQUEST, p('SignRequest')))).toEqual(['This method needs your signature.']);
    expect(await reasons(sign(g, nadia, 'Ben Okafor'))).toEqual(['The typed name does not match your name.']);
    expect(g.read(ben, 'PROT-3').state.Status).toBe('in review');
  });

  it('is never signed twice by one person, whatever roles they hold', async () => {
    const { g } = await waiting([
      'd:Holding-x a p:Holding ; p:identifier "Holding-x" ; p:holder d:person-ben ; p:holds ls:ClinicalScientist ; p:heldFrom "2026-01-05"^^xsd:date ; p:grantReason "Covers" ; p:holdingStatus p:HoldingStatus-granted .',
    ]);
    expect(await reasons(sign(g, ben, 'Ben Okafor'))).toEqual(['You have already signed it, so someone else must sign it']);
  });

  it('holds separation of duties for the later signer too', async () => {
    const { g } = await waiting(['ls:ApproveProtocol p:notBy ls:draftedBy . ls:draftedBy rdfs:label "drafted by" . d:PROT-3 ls:draftedBy d:person-nadia .']);
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['PROT-3: drafted by you, so someone else must sign it']);
    expect((await sign(g, rosa, 'Rosa Ferreira')).completed).toBeDefined();
  });

  it('ends when a signer declines, with their reason, and can be started again', async () => {
    const { g } = await waiting();
    expect(await reasons(g.commit(nadia, REQUEST, p('DeclineToSign'), {}))).toEqual(['Why is required']);
    await g.commit(nadia, REQUEST, p('DeclineToSign'), { reason: 'The washout is too short' });
    const request = g.read(ben, REQUEST);
    expect(request).toMatchObject({ state: { Status: 'declined' }, properties: { 'declined by': 'Nadia Haddad', 'why declined': 'The washout is too short' } });
    expect(request.signing?.signers).toHaveLength(1);
    expect(g.read(ben, 'PROT-3').state.Status).toBe('in review');
    expect(g.notifications(ben)[0]).toMatchObject({ kind: 'needsYou', title: 'Approve protocol declined', message: 'Nadia Haddad declined to sign SigningRequest-1 for PROT-3: The washout is too short', clearedBy: [{ method: ls('ApproveProtocol'), label: 'Approve protocol' }] });
    expect((await g.commit(ben, 'PROT-3', ls('ApproveProtocol'), {}, { typedName: 'Ben Okafor' })).awaiting?.identifier).toBe('SigningRequest-2');
  });

  it('is withdrawn only by the person who started it', async () => {
    const { g } = await waiting();
    expect(await reasons(g.commit(nadia, REQUEST, p('WithdrawSigning')))).toEqual(['Your role cannot run this method']);
    await g.commit(ben, REQUEST, p('WithdrawSigning'));
    expect(g.read(ben, REQUEST).state.Status).toBe('withdrawn');
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['The signing request has already ended']);
  });

  it('is voided by a change to what is signed, in the commit that makes it, which its preview says', async () => {
    const { g } = await waiting();
    // An objective specified in the protocol is part of it, so adding one changes what was signed.
    const values = { objectiveText: 'Reduce flares at week 12', objectiveLevel: `${NS.lst}ObjectiveLevel-secondary` };
    const preview = await g.previewCreate(nadia, ls('Objective'), values, 'PROT-3');
    expect(preview.changes).toContainEqual(expect.objectContaining({ subjectLabel: REQUEST, newLabel: 'voided' }));
    await g.create(nadia, ls('Objective'), values, 'PROT-3');
    expect(g.read(ben, REQUEST)).toMatchObject({ state: { Status: 'voided' }, signing: { signers: [expect.objectContaining({ signerName: 'Ben Okafor' })] } });
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['The signing request has already ended']);
    expect(g.notifications(ben)[0]).toMatchObject({ kind: 'needsYou', title: 'Approve protocol needs signing again' });
    expect((await g.methods(ben, 'PROT-3')).find((m) => m.label === 'Approve protocol')).toMatchObject({ available: true });
  });

  it('signs the other objects the change touches too, and stands while anything else changes', async () => {
    const { g } = await waiting();
    await g.commit(ben, 'Q-05', ls('CloseQuery'));
    expect(g.read(ben, REQUEST).state.Status).toBe('waiting');
    // Approving PROT-3 supersedes PROT-2, so PROT-2 is part of what is signed.
    const store = storeOf(g);
    const r = signingRequest(store, `${NS.d}${REQUEST}`);
    expect(r.also).toEqual([`${NS.d}PROT-2`]);
    expect(await fingerprintOf(store, r)).toBe(r.fingerprint);
    store.update(`PREFIX ls: <${NS.ls}> DELETE { ?p ls:primaryObjective ?o } INSERT { ?p ls:primaryObjective "Another" } WHERE { VALUES ?p { <${NS.d}PROT-2> } OPTIONAL { ?p ls:primaryObjective ?o } }`);
    expect(await fingerprintOf(store, r)).not.toBe(r.fingerprint);
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['PROT-3 has changed since it was signed, so the signatures no longer count. Ben Okafor may withdraw the request and start again']);
  });

  it('waits no longer than its practice allows', async () => {
    const { g, clock } = await waiting(['ls:ProtocolApproval-1.0 p:waitsAtMost 30 .']);
    clock.now = new Date('2027-02-10T09:00:00Z');
    expect(g.read(ben, REQUEST).signing).toMatchObject({ waitingDays: 30, atMostDays: 30 });
    clock.now = new Date('2027-02-11T09:00:00Z');
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['It has waited longer than the 30 days its practice allows, so it can no longer be signed. Ben Okafor may withdraw it and start again']);
    await g.commit(ben, REQUEST, p('WithdrawSigning'));
  });

  it('checks the first signer again at the last signature', async () => {
    const { g, clock } = await waiting(['d:Holding-2 p:heldUntil "2027-01-20"^^xsd:date .']);
    clock.now = new Date('2027-01-21T09:00:00Z');
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['Ben Okafor started this and can no longer run Approve protocol on PROT-3: they no longer hold a role that may run it. Decline it, so it can be started again']);
    expect(g.read(nadia, 'PROT-3').state.Status).toBe('in review');
  });

  it('passes from signer to signer in order, and checks each earlier one still holds their role', async () => {
    const third = `ls:ProtocolApproval-1.0 p:furtherSigner ls:third . ls:third a p:FurtherSigner ; p:order 2 ; p:signerRole ls:ClinicalScientist ; p:signerMeaning "Witness: I saw this approved." .`;
    const { g, clock } = await waiting([third, 'd:Holding-9 p:heldUntil "2027-01-20"^^xsd:date .']);
    const second = await sign(g, nadia, 'Nadia Haddad');
    expect(second).toMatchObject({ awaiting: { identifier: REQUEST, roleLabel: 'Clinical Scientist' }, changes: [] });
    expect(second.completed).toBeUndefined();
    expect(await reasons(sign(g, nadia, 'Nadia Haddad'))).toEqual(['You have already signed it, so someone else must sign it']);
    clock.now = new Date('2027-01-21T09:00:00Z');
    expect(await reasons(sign(g, rosa, 'Rosa Ferreira'))).toEqual(['Nadia Haddad signed as a Clinical Scientist and no longer holds that role. Ben Okafor may withdraw the request and start again']);
    clock.now = new Date('2027-01-20T09:00:00Z');
    expect((await sign(g, rosa, 'Rosa Ferreira')).completed?.signedBy).toEqual(['Ben Okafor', 'Nadia Haddad', 'Rosa Ferreira']);
  });

  it('exists only for those who may see what it is on', async () => {
    const { g } = await waiting([PERSONAL]);
    expect(g.read(nadia, REQUEST).identifier).toBe(REQUEST);
    expect(() => g.read(chloe, REQUEST)).toThrow(`No object ${REQUEST}`);
    expect(g.find(chloe, p('SigningRequest'))).toEqual([]);
  });

  it('survives a restart, and is signed after it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pablo-signing-'));
    try {
      const open = () => openGateway(join(dir, 'journal.jsonl'), { developmentSignatures: true, now: () => new Date('2027-01-11T09:00:00Z') });
      const g = open();
      await g.commit(ben, 'PROT-3', ls('SendProtocolForReview'));
      await g.commit(ben, 'PROT-3', ls('ApproveProtocol'), {}, { typedName: 'Ben Okafor' });
      expect((await sign(open(), nadia, 'Nadia Haddad')).completed).toBeDefined();
      const again = open();
      expect(again.read(ben, 'PROT-3').state.Status).toBe('approved');
      expect(again.notifications(ben)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
