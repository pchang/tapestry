import type * as oxigraph from 'oxigraph';
import { accessibleTypes } from './access';
import { ask, NS, select } from './ontology';
import { CLASS, ruleSlots } from './problemClasses';

/**
 * Practices (platform spec 3.3, Practices and The notary practice): how a kind of step is carried out well wherever it
 * appears. A practice is data, in versions; a world names the one it uses for a class, and a method may name a variant.
 * It adds to the gateway's floor and never takes from it: whatever a version says that the platform does not define, or
 * cannot yet run, is refused, so nothing it asks for is ever silently left out.
 */

/** The classes a signed method's commit can be of: the only ones the platform runs a practice for yet. */
const SIGNED_CLASSES: string[] = [CLASS.vouching, CLASS.noReturn];

/** What each part of a practice may hold: for a version, its declaration, its guidance and the parts of the procedure the platform runs. */
const PRACTICE_TERMS = [`${NS.rdf}type`, `${NS.rdfs}label`, `${NS.rdfs}comment`, ...['servesClass', 'whenSigned', 'adaptsPractice'].map((t) => `${NS.p}${t}`)];
const VERSION_TERMS = [`${NS.rdf}type`, ...['versionOfPractice', 'practiceVersion', 'owner', 'approvedOn', 'guidance', 'wording', 'furtherSigner', 'waitsAtMost'].map((t) => `${NS.p}${t}`)];
const SIGNER_TERMS = [`${NS.rdf}type`, ...['order', 'signerRole', 'signerMeaning'].map((t) => `${NS.p}${t}`)];
const WORDING_TERMS = [`${NS.rdf}type`, `${NS.p}forMeaning`, `${NS.p}wordingText`];

/** The practice a signed method runs under today. */
export interface PracticeInForce {
  practice: string;
  label: string;
  /** The version, by IRI, which the commit records. */
  version: string;
  number: string;
  pinned: boolean;
}

/** A signer after the first (spec 3.3, The notary practice): the role they hold and what their signature means. */
export interface FurtherSigner {
  role: string;
  roleLabel: string;
  meaning: string;
}

const local = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
const labelOf = (store: oxigraph.Store, iri: string) => select(store, `SELECT ?l WHERE { <${iri}> rdfs:label ?l }`)[0]?.l ?? local(iri);
const values = (store: oxigraph.Store, subject: string, property: string) => select(store, `SELECT ?v WHERE { <${subject}> p:${property} ?v } ORDER BY ?v`).map((r) => r.v);
/** What the world's own ontology says, as it says its look and its pins. */
const ofWorld = (store: oxigraph.Store, property: string) => select(store, `SELECT DISTINCT ?v WHERE { ?o a owl:Ontology ; p:namespace ?n ; p:${property} ?v } ORDER BY ?v`).map((r) => r.v);

/** The practice, what it adapts, what that adapts, and so on. Stops where it would come round again. */
function lineage(store: oxigraph.Store, practice: string): string[] {
  const line = [practice];
  for (let next = values(store, practice, 'adaptsPractice')[0]; next && !line.includes(next); next = values(store, next, 'adaptsPractice')[0]) line.push(next);
  return line;
}

const commitClass = (store: oxigraph.Store, method: string) => ruleSlots(store, method).find((s) => s.slot === 'commit')!.problemClass;

/** The practice the world names for signed steps of a class. */
const worldPractice = (store: oxigraph.Store, problemClass: string) => ofWorld(store, 'usesPractice').find((p) => values(store, p, 'servesClass').includes(problemClass));

interface VersionRow {
  version: string;
  number: string;
  approvedOn?: string;
}

const versionsOf = (store: oxigraph.Store, practice: string): VersionRow[] =>
  select(store, `SELECT ?version ?number ?on WHERE { ?version p:versionOfPractice <${practice}> ; p:practiceVersion ?number OPTIONAL { ?version p:approvedOn ?on } }`).map((r) => ({
    version: r.version,
    number: r.number,
    ...(r.on ? { approvedOn: r.on } : {}),
  }));

/** Orders version numbers part by part, so 1.10 comes after 1.9. */
function byNumber(a: VersionRow, b: VersionRow): number {
  const [x, y] = [a, b].map((v) => v.number.split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/**
 * The practice a signed method runs under on a day, given as YYYY-MM-DD: the method's variant, or else the world's, in the
 * version the method or the world pins, or else its latest approved. Undefined where the world names none: the step then
 * runs on its floor alone. Where one is named but none of its versions may run, the reason, never the floor alone.
 */
export function practiceFor(store: oxigraph.Store, method: string, today: string): PracticeInForce | { refused: string } | undefined {
  const practice = values(store, method, 'usesPractice')[0] ?? worldPractice(store, commitClass(store, method));
  if (!practice) return undefined;
  const label = labelOf(store, practice);
  const versions = versionsOf(store, practice);
  const pin = [...values(store, method, 'pinsPractice'), ...ofWorld(store, 'pinsPractice')].find((v) => versions.some((x) => x.version === v));
  const approved = (v: VersionRow) => v.approvedOn !== undefined && v.approvedOn <= today;
  const chosen = pin ? versions.find((v) => v.version === pin)! : versions.filter(approved).sort(byNumber).at(-1);
  if (!chosen) return { refused: `The signing practice ${label} has no approved version yet, so this cannot be signed` };
  if (!approved(chosen)) return { refused: `Version ${chosen.number} of the signing practice ${label} is pinned but not approved yet, so this cannot be signed` };
  return { practice, label, version: chosen.version, number: chosen.number, pinned: Boolean(pin) };
}

/**
 * The words the signer affirms: the version's own wording for the meaning in full, or else for its kind, the words before
 * its colon, such as Approval; or else the meaning itself.
 */
export function statementOf(store: oxigraph.Store, version: string | undefined, meaning: string): string {
  if (!version) return meaning;
  const wordings = new Map(select(store, `SELECT ?for ?text WHERE { <${version}> p:wording ?w . ?w p:forMeaning ?for ; p:wordingText ?text }`).map((r) => [r.for, r.text]));
  return wordings.get(meaning) ?? (meaning.includes(':') ? wordings.get(meaning.split(':')[0].trim()) : undefined) ?? meaning;
}

/** A practice version as a commit under it names it. */
export function practiceVersion(store: oxigraph.Store, version: string, pinned: boolean): PracticeInForce {
  const r = select(store, `SELECT ?practice ?number WHERE { <${version}> p:versionOfPractice ?practice ; p:practiceVersion ?number }`)[0];
  return { practice: r.practice, label: labelOf(store, r.practice), version, number: r.number, pinned };
}

/** The signers a version names after the person who runs the method, in the order they sign. */
export function furtherSigners(store: oxigraph.Store, version: string): FurtherSigner[] {
  return select(store, `SELECT ?role ?meaning WHERE { <${version}> p:furtherSigner ?s . ?s p:order ?order ; p:signerRole ?role ; p:signerMeaning ?meaning } ORDER BY ?order`).map((r) => ({
    role: r.role,
    roleLabel: labelOf(store, r.role),
    meaning: r.meaning,
  }));
}

/** How many days a version lets a change wait for its signatures, or undefined for no limit. */
export function waitsAtMost(store: oxigraph.Store, version: string): number | undefined {
  const days = values(store, version, 'waitsAtMost')[0];
  return days === undefined ? undefined : Number(days);
}

/** Everything a part of a practice says beyond what it may hold. */
const notRun = (store: oxigraph.Store, at: string, subject: string, terms: string[]) =>
  select(store, `SELECT DISTINCT ?term WHERE { <${subject}> ?term ?v } ORDER BY ?term`)
    .filter(({ term }) => !terms.includes(term))
    .map(({ term }) => `${at} declares ${local(term)}, which the platform does not run`);

/** Why a role cannot do its part with signing requests: read them, and run the methods it needs on them. */
function cannotUse(store: oxigraph.Store, role: string, methods: string[]): string[] {
  const label = labelOf(store, role);
  return [
    ...(accessibleTypes(store, role).has(`${NS.p}SigningRequest`) ? [] : [`${label} may not read a signing request`]),
    ...methods.filter((m) => !ask(store, `ASK { <${role}> p:mayRun p:${m} }`)).map((m) => `${label} may not run ${labelOf(store, `${NS.p}${m}`)} on a signing request`),
  ];
}

/** Why a method cannot have several signers yet: its commit rests on more than its inputs, which a signing request does not hold. */
function cannotWait(store: oxigraph.Store, method: string): string[] {
  const kinds: [string, string][] = [
    [`<${method}> p:onSet true`, 'acts on a set of objects'],
    [`<${method}> p:runsInBackground true`, 'runs in the background'],
    [`<${method}> p:effect/a p:Publication`, 'publishes'],
    [`<${method}> p:effect/a p:Drafting`, 'has its draft written by a model'],
    [`<${method}> p:input/p:takesFile true`, 'takes a file'],
    [`?skill p:serves <${method}>`, 'is served by a skill'],
  ];
  return kinds.filter(([pattern]) => ask(store, `ASK { ${pattern} }`)).map(([, why]) => why);
}

/** What is wrong with one version, against what the platform defines and runs. */
function versionProblems(store: oxigraph.Store, practice: string, { version, number }: VersionRow): string[] {
  const at = `${labelOf(store, practice)} ${number}`;
  const problems: string[] = [];
  if (!/^\d+(\.\d+)*$/.test(number)) problems.push(`${at}: a version is numbers separated by dots, such as 1.0`);
  if (!values(store, version, 'owner').some((o) => ask(store, `ASK { <${o}> a p:Role }`))) problems.push(`${at} has no owner, a role accountable for it`);
  if (values(store, version, 'approvedOn').some((on) => !/^\d{4}-\d{2}-\d{2}$/.test(on))) problems.push(`${at}: its approval is a date`);
  if (!values(store, version, 'guidance')[0]?.trim()) problems.push(`${at} has no guidance`);
  for (const property of ['practiceVersion', 'owner', 'approvedOn', 'guidance', 'versionOfPractice']) if (values(store, version, property).length > 1) problems.push(`${at} gives more than one ${labelOf(store, `${NS.p}${property}`)}`);
  problems.push(...notRun(store, at, version, VERSION_TERMS));
  const worded = new Set<string>();
  for (const wording of values(store, version, 'wording')) {
    problems.push(...notRun(store, at, wording, WORDING_TERMS));
    const [meanings, texts] = [values(store, wording, 'forMeaning'), values(store, wording, 'wordingText')];
    if (meanings.length !== 1 || texts.length !== 1 || !meanings[0].trim() || !texts[0].trim()) {
      problems.push(`${at}: each wording gives one meaning and the words for it`);
      continue;
    }
    if (worded.has(meanings[0])) problems.push(`${at} words ${meanings[0]} twice`);
    worded.add(meanings[0]);
  }
  const signers = values(store, version, 'furtherSigner');
  const places = new Set<string>();
  for (const signer of signers) {
    problems.push(...notRun(store, at, signer, SIGNER_TERMS));
    const [orders, roles, meanings] = [values(store, signer, 'order'), values(store, signer, 'signerRole'), values(store, signer, 'signerMeaning')];
    if (orders.length !== 1 || !/^[1-9]\d*$/.test(orders[0]) || roles.length !== 1 || meanings.length !== 1 || !meanings[0].trim()) {
      problems.push(`${at}: each further signer gives one place in the order, one role and one meaning`);
      continue;
    }
    if (places.has(orders[0])) problems.push(`${at} gives two signers the same place in the order`);
    places.add(orders[0]);
    const [role] = roles;
    if (!ask(store, `ASK { <${role}> a p:Role }`)) problems.push(`${at}: a signer's role, ${local(role)}, is not a role`);
    else if (ask(store, `ASK { <${role}> p:forAgents true }`)) problems.push(`${at}: ${labelOf(store, role)} is a role for agents, who never sign`);
    else problems.push(...cannotUse(store, role, ['SignRequest', 'DeclineToSign']).map((why) => `${at}: ${why}`));
  }
  const limits = values(store, version, 'waitsAtMost');
  if (limits.length > 1 || limits.some((d) => !/^[1-9]\d*$/.test(d))) problems.push(`${at}: how long a change waits is one whole number of days`);
  if (limits.length && !signers.length) problems.push(`${at} limits how long a change waits, but names no further signer to wait for`);
  return problems;
}

/** Everything wrong with the practices a world declares and names, each as a sentence (platform spec 3.3, Refused, never skipped). */
export function practiceErrors(store: oxigraph.Store): string[] {
  const problems: string[] = [];
  const practices = select(store, `SELECT ?p WHERE { ?p a p:Practice } ORDER BY ?p`).map((r) => r.p);
  const isPractice = (iri: string) => practices.includes(iri);

  for (const practice of practices) {
    const label = labelOf(store, practice);
    const serves = values(store, practice, 'servesClass');
    if (!ask(store, `ASK { <${practice}> rdfs:label ?l ; rdfs:comment ?c }`)) problems.push(`${label} needs a name and a sentence on when it applies`);
    if (!serves.length) problems.push(`${label} serves no problem class`);
    if (serves.length && !(ask(store, `ASK { <${practice}> p:whenSigned true }`) && serves.every((c) => SIGNED_CLASSES.includes(c))))
      problems.push(`${label} is not a practice for signing, the only kind the platform runs yet`);
    const adapts = values(store, practice, 'adaptsPractice');
    if (adapts.length > 1) problems.push(`${label} adapts more than one practice`);
    for (const original of adapts) {
      if (!isPractice(original)) problems.push(`${label} adapts ${local(original)}, which is not a practice`);
      else if (lineage(store, original).includes(practice)) problems.push(`${label} adapts itself`);
      else if (serves.some((c) => !values(store, original, 'servesClass').includes(c))) problems.push(`${label} serves a class ${labelOf(store, original)}, which it adapts, does not`);
    }
    problems.push(...notRun(store, label, practice, PRACTICE_TERMS));
    const versions = versionsOf(store, practice);
    const numbers = versions.map((v) => v.number);
    for (const n of new Set(numbers.filter((x, i) => numbers.indexOf(x) !== i))) problems.push(`${label} has two versions ${n}`);
    for (const v of versions) problems.push(...versionProblems(store, practice, v));
  }
  for (const { v } of select(store, `SELECT ?v WHERE { ?v a p:PracticeVersion FILTER NOT EXISTS { ?v p:versionOfPractice ?p ; p:practiceVersion ?n . ?p a p:Practice } } ORDER BY ?v`))
    problems.push(`${local(v)} is a version of no practice, or has no number`);

  // The floor (spec 3.4, Electronic signatures): a signature on a request takes its meaning from the practice; any other with no
  // meaning binds nothing, and would be left out.
  for (const { m } of select(store, `SELECT ?m WHERE { ?m p:requiresSignature true FILTER NOT EXISTS { ?m p:signatureMeaning ?x FILTER(REGEX(?x, "[^ ]")) } FILTER NOT EXISTS { ?m p:effect/a p:GiveSignature } } ORDER BY ?m`))
    problems.push(`${labelOf(store, m)} needs a signature but does not say what signing means`);

  // Naming one: the world at most one for a class, a method the world's or a variant of it.
  const byWorld = ofWorld(store, 'usesPractice');
  for (const p of byWorld) if (!isPractice(p)) problems.push(`The world uses ${local(p)}, which is not a practice`);
  for (const c of SIGNED_CLASSES) {
    const named = byWorld.filter((p) => values(store, p, 'servesClass').includes(c));
    if (named.length > 1) problems.push(`The world uses ${named.map((p) => labelOf(store, p)).join(' and ')} for ${labelOf(store, c)}, where it may use one`);
  }
  const used = new Set(byWorld.filter(isPractice));
  for (const { m } of select(store, `SELECT DISTINCT ?m WHERE { ?m a p:Method ; p:usesPractice|p:pinsPractice ?x } ORDER BY ?m`)) {
    const label = labelOf(store, m);
    if (!ask(store, `ASK { <${m}> p:requiresSignature true }`)) {
      problems.push(`${label} names a signing practice but needs no signature`);
      continue;
    }
    const problemClass = commitClass(store, m);
    const ofClass = worldPractice(store, problemClass);
    const named = values(store, m, 'usesPractice');
    if (named.length > 1) problems.push(`${label} names more than one practice`);
    for (const p of named) {
      if (!isPractice(p)) problems.push(`${label} uses ${local(p)}, which is not a practice`);
      else if (!values(store, p, 'servesClass').includes(problemClass)) problems.push(`${label} uses ${labelOf(store, p)}, which does not serve ${labelOf(store, problemClass)}`);
      else if (!ofClass || !lineage(store, p).includes(ofClass)) problems.push(`${label} uses ${labelOf(store, p)}, which is not the world's practice or a variant of it`);
      else used.add(p);
    }
    const practice = named[0] ?? ofClass;
    const pins = values(store, m, 'pinsPractice');
    if (pins.length > 1) problems.push(`${label} pins more than one version`);
    for (const pin of pins) if (!practice || !ask(store, `ASK { <${pin}> p:versionOfPractice <${practice}> }`)) problems.push(`${label} pins ${local(pin)}, which is not a version of the practice it uses`);
  }

  // Several signers (spec 3.3, The notary practice): only where the change can wait, and where whoever starts it can withdraw it.
  for (const { m } of select(store, `SELECT ?m WHERE { ?m p:requiresSignature true ; p:signatureMeaning ?x } ORDER BY ?m`)) {
    const practice = values(store, m, 'usesPractice')[0] ?? worldPractice(store, commitClass(store, m));
    if (!practice || !versionsOf(store, practice).some((v) => values(store, v.version, 'furtherSigner').length)) continue;
    for (const why of cannotWait(store, m)) problems.push(`${labelOf(store, m)} ${why}, so it cannot wait for several signers yet`);
    for (const { role } of select(store, `SELECT ?role WHERE { ?role p:mayRun <${m}> } ORDER BY ?role`))
      for (const why of cannotUse(store, role, ['WithdrawSigning'])) problems.push(`${labelOf(store, m)} needs several signers, but ${why}`);
  }

  const worldPins = ofWorld(store, 'pinsPractice');
  for (const pin of worldPins) if (![...used].some((p) => ask(store, `ASK { <${pin}> p:versionOfPractice <${p}> }`))) problems.push(`The world pins ${local(pin)}, which is not a version of a practice it uses`);
  for (const p of used) {
    if (worldPins.filter((pin) => ask(store, `ASK { <${pin}> p:versionOfPractice <${p}> }`)).length > 1) problems.push(`The world pins more than one version of ${labelOf(store, p)}`);
    if (!versionsOf(store, p).some((v) => v.approvedOn)) problems.push(`${labelOf(store, p)} is used but has no approved version`);
  }
  for (const { pin } of select(store, `SELECT DISTINCT ?pin WHERE { ?x p:pinsPractice ?pin . ?pin a p:PracticeVersion FILTER NOT EXISTS { ?pin p:approvedOn ?on } } ORDER BY ?pin`))
    problems.push(`${local(pin)} is pinned but was never approved`);
  return problems;
}

/** Refuses a world whose practices are not sound, naming every reason. */
export function checkPractices(store: oxigraph.Store): void {
  const errors = practiceErrors(store);
  if (errors.length) throw new Error(`The world's practices cannot run (platform spec 3.3, Practices):\n- ${errors.join('\n- ')}`);
}
