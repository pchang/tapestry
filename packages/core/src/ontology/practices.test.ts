import { parse, type Quad, type Store } from 'oxigraph';
import { describe, expect, it } from 'vitest';
import { loadLifeSciences } from '../test/lifeSciences';
import { NS } from './ontology';
import { practiceErrors, practiceFor, statementOf } from './practices';

// Practices (platform spec 3.3, Practices and The notary practice).
const PREFIX = `@prefix p: <${NS.p}> . @prefix ls: <${NS.ls}> . @prefix rdfs: <${NS.rdfs}> . @prefix xsd: <${NS.xsd}> .\n`;
const WORLD = '<https://w3id.org/pablo-platform/life-sciences>';
const SUBMIT = `${NS.ls}Submit`;
const TODAY = '2027-06-01';

/** A version of a practice, sound unless told otherwise; an empty date leaves it unapproved. */
const version = (practice: string, number: string, approved = '2027-01-01', more = '') =>
  `${practice}-${number} a p:PracticeVersion ; p:versionOfPractice ${practice} ; p:practiceVersion "${number}" ; p:owner p:StructureSteward ; p:guidance "Help them decide." ${approved ? `; p:approvedOn "${approved}"^^xsd:date` : ''} ${more} .\n`;
/** The sponsor's own variant of the notary. */
const OURS = 'ls:Ours a p:Practice ; rdfs:label "Our notary" ; rdfs:comment "Signing here." ; p:adaptsPractice p:Notary ; p:servesClass p:Vouching, p:PointOfNoReturn ; p:whenSigned true .\n';
// Loading the ontology takes seconds on a slow machine, so one store is loaded for every test. Making a world removes what
// the last one added, so a test finishes with one world before it makes the next.
const { store } = loadLifeSciences();
let added: Quad[] = [];
function world(...turtle: string[]): Store {
  for (const q of added) store.delete(q);
  added = parse(PREFIX + turtle.join('\n'), { format: 'text/turtle' }).filter((q) => !store.has(q));
  for (const q of added) store.add(q);
  return store;
}
const running = (store: Store, method = SUBMIT, today = TODAY) => practiceFor(store, method, today);

const further = (role: string, order: number) => `ls:ProtocolApproval-1.0 p:furtherSigner ls:another . ls:another a p:FurtherSigner ; p:order ${order} ; p:signerRole ${role} ; p:signerMeaning "Witness: I saw this." .`;

describe('the practice a signed method runs under', () => {
  it('is the world’s, in its latest approved version', () => {
    expect(practiceErrors(world())).toEqual([]);
    expect(running(world())).toEqual({ practice: `${NS.p}Notary`, label: 'Notary', version: `${NS.p}Notary-1.0`, number: '1.0', pinned: false });
    const later = world(version('p:Notary', '1.9'), version('p:Notary', '1.10'), version('p:Notary', '2.0', '2028-01-01'), version('p:Notary', '3.0', ''));
    expect(practiceErrors(later)).toEqual([]);
    expect(running(later)).toMatchObject({ number: '1.10' });
  });

  it('is the method’s variant where it names one, for that method only', () => {
    const store = world(OURS, version('ls:Ours', '1.0'), 'ls:Submit p:usesPractice ls:Ours .');
    expect(practiceErrors(store)).toEqual([]);
    expect(running(store)).toMatchObject({ label: 'Our notary' });
    expect(running(store, `${NS.ls}SignExperiment`)).toMatchObject({ label: 'Notary' });
  });

  it('stays at a pinned version, the method’s pin before the world’s', () => {
    const versions = version('p:Notary', '1.1') + version('p:Notary', '1.2');
    const byWorld = world(versions, `${WORLD} p:pinsPractice p:Notary-1.0 .`);
    expect(practiceErrors(byWorld)).toEqual([]);
    expect(running(byWorld)).toMatchObject({ number: '1.0', pinned: true });
    const byMethod = world(versions, `${WORLD} p:pinsPractice p:Notary-1.0 .`, 'ls:Submit p:pinsPractice p:Notary-1.1 .');
    expect(running(byMethod)).toMatchObject({ number: '1.1', pinned: true });
    expect(running(byMethod, `${NS.ls}SignExperiment`)).toMatchObject({ number: '1.0', pinned: true });
  });

  it('is refused, never dropped to the floor alone, when no version may run today', () => {
    expect(running(world(), SUBMIT, '2026-12-25')).toEqual({ refused: 'The signing practice Notary has no approved version yet, so this cannot be signed' });
    const pinned = world(version('p:Notary', '2.0', '2028-01-01'), 'ls:Submit p:pinsPractice p:Notary-2.0 .');
    expect(running(pinned)).toEqual({ refused: 'Version 2.0 of the signing practice Notary is pinned but not approved yet, so this cannot be signed' });
  });
});

describe('the statement', () => {
  it('is the wording for the meaning in full, then for its kind, then the meaning itself', () => {
    const worded = world(OURS, version('ls:Ours', '1.0', '2027-01-01', '; p:wording ls:W1, ls:W2'),
      'ls:W1 a p:StatementWording ; p:forMeaning "Approval" ; p:wordingText "I reviewed it and approve it." .',
      'ls:W2 a p:StatementWording ; p:forMeaning "Approval: Go." ; p:wordingText "Go ahead." .');
    expect(practiceErrors(worded)).toEqual([]);
    const words = (meaning: string) => statementOf(worded, `${NS.ls}Ours-1.0`, meaning);
    expect(words('Approval: Go.')).toBe('Go ahead.');
    expect(words('Approval: Something else.')).toBe('I reviewed it and approve it.');
    expect(words('Authorship: Mine.')).toBe('Authorship: Mine.');
    expect(statementOf(worded, undefined, 'Approval: Go.')).toBe('Approval: Go.');
  });
});

describe('a practice the platform cannot run as written is refused', () => {
  const other = 'ls:Other a p:Practice ; rdfs:label "Other" ; rdfs:comment "Another." ; p:servesClass p:Vouching, p:PointOfNoReturn ; p:whenSigned true .\n' + version('ls:Other', '1.0');
  it.each([
    ['a part of the procedure not built or not known', [version('p:Notary', '1.1', '2027-01-01', '; p:signers 2')], 'Notary 1.1 declares signers, which the platform does not run'],
    ['the same, said on the practice', ['p:Notary p:signers 2 .'], 'Notary declares signers, which the platform does not run'],
    ['a further signer in two roles', ['ls:ProtocolApproval-1.0-scientist p:signerRole ls:MedicalWriter .'], 'Protocol approval 1.0: each further signer gives one place in the order, one role and one meaning'],
    ['a further signer whose role may not sign or decline', [further('ls:MedicalWriter', 2)], 'Protocol approval 1.0: Medical Writer may not run Sign on a signing request'],
    ['a further signer who is an agent', [further('ls:ExternalCROAgent', 2)], 'Protocol approval 1.0: External CRO agent is a role for agents, who never sign'],
    ['two further signers in one place', [further('ls:ClinicalScientist', 1)], 'Protocol approval 1.0 gives two signers the same place in the order'],
    ['a limit on waiting with nobody to wait for', ['p:Notary-1.0 p:waitsAtMost 30 .'], 'Notary 1.0 limits how long a change waits, but names no further signer to wait for'],
    ['a limit that is not a number of days', ['ls:ProtocolApproval-1.0 p:waitsAtMost 0 .'], 'Protocol approval 1.0: how long a change waits is one whole number of days'],
    ['several signers on a method that runs in the background', ['ls:ApproveProtocol p:runsInBackground true .'], 'Approve protocol runs in the background, so it cannot wait for several signers yet'],
    ['several signers where whoever starts it may not withdraw it', ['ls:Submit p:usesPractice ls:ProtocolApproval .'], 'Submit needs several signers, but Drug Safety Physician may not run Withdraw on a signing request'],
    ['a signed method with no meaning', ['ls:Triage p:requiresSignature true .'], 'Triage needs a signature but does not say what signing means'],
    ['a class the platform runs no practice for', ['ls:Courier a p:Practice ; rdfs:label "Courier" ; rdfs:comment "Passing work on." ; p:servesClass p:HandingOver .'], 'Courier is not a practice for signing, the only kind the platform runs yet'],
    ['signing without being only for signed steps', ['ls:Loose a p:Practice ; rdfs:label "Loose" ; rdfs:comment "Any." ; p:servesClass p:Vouching .'], 'Loose is not a practice for signing, the only kind the platform runs yet'],
    ['two for one class', [other, `${WORLD} p:usesPractice ls:Other .`], 'The world uses Other and Notary for Vouching, where it may use one'],
    ['an unrelated practice on a method', [other, 'ls:Submit p:usesPractice ls:Other .'], "Submit uses Other, which is not the world's practice or a variant of it"],
    ['a practice on a method that is not signed', ['ls:Triage p:usesPractice p:Notary .'], 'Triage names a signing practice but needs no signature'],
    ['a pin to another practice’s version', [other, 'ls:Submit p:pinsPractice ls:Other-1.0 .'], 'Submit pins Other-1.0, which is not a version of the practice it uses'],
    ['a pin to a version never approved', [version('p:Notary', '1.1', ''), 'ls:Submit p:pinsPractice p:Notary-1.1 .'], 'Notary-1.1 is pinned but was never approved'],
    ['a practice in use with no approved version', [OURS, version('ls:Ours', '1.0', ''), 'ls:Submit p:usesPractice ls:Ours .'], 'Our notary is used but has no approved version'],
    ['a variant of itself', ['p:Notary p:adaptsPractice p:Notary .'], 'Notary adapts itself'],
    ['an empty wording', [version('p:Notary', '1.1', '2027-01-01', '; p:wording ls:W'), 'ls:W p:forMeaning "Approval" ; p:wordingText " " .'], 'Notary 1.1: each wording gives one meaning and the words for it'],
    ['a version with no owner', [version('p:Notary', '1.1').replace('p:owner p:StructureSteward ;', '')], 'Notary 1.1 has no owner, a role accountable for it'],
    ['two versions of one number', [version('p:Notary', '1.1'), version('p:Notary', '1.1').replace('p:Notary-1.1', 'p:Again')], 'Notary has two versions 1.1'],
  ])('%s', (_, turtle, problem) => {
    expect(practiceErrors(world(...(turtle as string[])))).toContain(problem);
  });
});
