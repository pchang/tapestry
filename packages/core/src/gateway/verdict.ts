import type { BriefingFigure, BriefingView } from './briefing';

/**
 * The verdict of a briefing, worded by a connected model (platform spec 3.3, Briefings, The verdict, worded by a model).
 * Browser-safe: what the model is given, and what the gateway checks in the sentence it gives back. The health is always
 * the rules', and the rules' sentence stands wherever a model's does not pass.
 */

/** The longest sentence a verdict may be. */
export const VERDICT_LENGTH = 160;

/** An object as the model is told of it: never its title, nor any other text from its record. */
export interface VerdictObject {
  identifier: string;
  type: string;
  state: Record<string, string>;
}

/** Everything the model is given. Figures, names from the ontology and identifiers: never a record. */
export interface VerdictFacts {
  about: VerdictObject & { typeDescription?: string };
  /** The person's roles, by name. The person is not named. */
  roles: string[];
  /** True when the person's assignments limit what the figures cover. */
  coversOnlyTheirAssignments?: true;
  rules: { health?: string; sentence: string };
  yourMove: {
    /** Tasks open on the object itself, each the person's or held by these roles. */
    next: { task: string; holder: string }[];
    mine: { task: string; on: string; count: number }[];
    heldByOthers: { role: string; count: number }[];
  };
  figures: VerdictFigure[];
  /** What an expert would look at first, from each briefing used. */
  guidance: string[];
}

export interface VerdictFigure {
  tier: 'vital sign' | 'shape' | 'specifics';
  name: string;
  counts: string;
  count?: number;
  outOf?: { count: number; what?: string };
  /** A number the objects counted hold: their total, or the middle one with the lowest and highest. */
  amount?: BriefingFigure['amount'];
  health?: string;
  date?: string;
  parts?: { name: string; count: number }[];
  /** The first few objects behind it. */
  objects?: VerdictObject[];
}

export interface VerdictRequest {
  facts: VerdictFacts;
  maxLength: number;
  /** A sentence the model gave that did not pass, and why, when it is asked again. */
  refused?: { sentence: string; problems: string[] };
}

export interface WordedVerdict {
  sentence: string;
  /** The model, as the provider reports it. */
  model: string;
}

/** A connected model that words a verdict from what it is given alone. Rejects when it fails or declines. */
export interface VerdictModel {
  readonly model: string;
  word(request: VerdictRequest): Promise<WordedVerdict>;
}

/** What the model is given for an overview, or nothing where there is no figure and no work to speak of. */
export function verdictFacts(view: BriefingView, about: VerdictFacts['about'], roles: string[], guidance: string[], objectOf: (iri: string) => VerdictObject): VerdictFacts | undefined {
  const figure = (tier: VerdictFigure['tier']) => (f: BriefingFigure): VerdictFigure => ({
    tier,
    name: f.label,
    counts: f.comment,
    ...(f.count === undefined ? {} : { count: f.count }),
    ...(f.whole ? { outOf: { count: f.whole.count, ...(f.whole.label ? { what: f.whole.label } : {}) } } : {}),
    ...(f.amount ? { amount: f.amount } : {}),
    ...(f.health ? { health: f.health } : {}),
    ...(f.on ? { date: `${f.on.label} ${f.on.date}` } : f.asOf ? { date: `as of ${f.asOf}` } : {}),
    ...(f.parts ? { parts: f.parts.map((p) => ({ name: p.label, count: p.count })) } : {}),
    ...(f.objects ? { objects: f.objects.map((o) => objectOf(o.iri)) } : {}),
  });
  const figures = [...view.vitalSigns.shown.map(figure('vital sign')), ...view.shape.shown.map(figure('shape')), ...view.specifics.shown.map(figure('specifics'))];
  const { next = [], mine, held } = view.yourMove;
  if (!figures.length && !next.length && !mine.length && !held.length) return undefined;
  return {
    about,
    roles,
    ...(view.scoped ? { coversOnlyTheirAssignments: true as const } : {}),
    rules: { ...(view.verdict.health ? { health: view.verdict.health } : {}), sentence: view.verdict.sentence },
    yourMove: {
      next: next.map((n) => ({ task: n.label, holder: n.mine ? 'the person' : n.roles.join(' or ') || 'nobody' })),
      mine: mine.map((w) => ({ task: w.label, on: w.count === 1 ? w.typeLabel : w.pluralLabel, count: w.count })),
      heldByOthers: held.map((h) => ({ role: h.role ?? 'nobody', count: h.count })),
    },
    figures,
    guidance,
  };
}

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const IN_WORDS = new Map([...UNITS.map((w, i) => [w, i] as const), ...TENS.map((w, i) => [w, (i + 2) * 10] as const)]);
/** Words that say a number the model worked out. */
const WORKED_OUT = /%|\b(?:per ?cent|percentage|half|halves|thirds?|quarters?|fifths?|tenths?|dozens?|hundreds?|thousands?|double[ds]?|twice|triple[ds]?|average|times as)\b/i;
const HEALTHS = [['at risk', 'at risk'], ['on watch', 'watch'], ['on track', 'on track']] as const;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The ways a date may be written: 2026-11-17, November 17, 2026, Nov 17, 17 November. */
function datesAs(iso: string): string[] {
  const [year, month, day] = iso.split('-').map(Number);
  const name = MONTHS[month - 1];
  return [iso, ...[name, name.slice(0, 3)].flatMap((m) => [`${m} ${day}, ${year}`, `${m} ${day}`, `${day} ${m} ${year}`, `${day} ${m}`])];
}

/** Every text and number in a value, however deep. */
function* leaves(value: unknown): Generator<string | number> {
  if (typeof value === 'string' || typeof value === 'number') yield value;
  else if (value && typeof value === 'object') for (const v of Object.values(value)) yield* leaves(v);
}

/**
 * Why a sentence cannot stand as the verdict, each reason in words the model can act on; none when it can. `objectsNamed`
 * gives which of some words are the identifier of an object in the graph.
 */
export function verdictProblems(sentence: string, facts: VerdictFacts, objectsNamed: (words: string[]) => string[]): string[] {
  const problems: string[] = [];
  if (!sentence) return ['It is empty'];
  if (sentence.length > VERDICT_LENGTH) problems.push(`It is ${sentence.length} characters, over ${VERDICT_LENGTH}`);
  if (/[*_`#<>[\]{}|]|:\/\//.test(sentence)) problems.push('It is not plain text');

  // The guidance is advice, not a fact: nothing in it may be cited.
  const { guidance: _guidance, ...cited } = facts;
  const given = [...leaves(cited)];
  const texts = given.filter((v): v is string => typeof v === 'string');
  const identifiers = [facts.about.identifier, ...facts.figures.flatMap((f) => [...(f.objects ?? []).map((o) => o.identifier), ...(f.parts ?? []).map((p) => p.name)])];
  const dates = texts.flatMap((t) => t.match(/\d{4}-\d{2}-\d{2}/g) ?? []).flatMap(datesAs);
  const names = [...facts.figures.flatMap((f) => [f.name, ...(f.parts ?? []).map((p) => p.name)]), ...facts.figures.flatMap((f) => (f.objects ?? []).flatMap((o) => Object.values(o.state))), ...Object.values(facts.about.state)];
  // What it was given whole, such as SITE-3 or "Week of Dec 21", is not a number it cites.
  const known = [...new Set([...identifiers, ...dates, ...names.filter((n) => /\d/.test(n) && /[a-z]/i.test(n))])].sort((a, b) => b.length - a.length);
  const rest = known.reduce((text, name) => text.replace(new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`, 'gi'), ' '), sentence);

  if (/[.!?]["')]*\s+\S/.test(rest) || /[\r\n]/.test(sentence)) problems.push('It is more than one sentence');

  const words = [...new Set(rest.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean))];
  // Terms of the ontology have identifiers too, such as the relationship "holds", so only a word written as one is looked up.
  const others = new Set([...objectsNamed(words.filter((w) => /\d|\p{Lu}.*\p{Lu}/u.test(w))), ...words.filter((w) => /^[A-Z][A-Za-z]*-?\w*\d/.test(w))]);
  for (const name of others) problems.push(`It names ${name}, which it was not given`);

  const allowed = new Set<number>(given.flatMap((v) => (typeof v === 'number' ? [v] : [])));
  for (const n of facts.rules.sentence.match(/\d+/g) ?? []) allowed.add(Number(n));
  const plain = [...others].reduce((text, name) => text.replaceAll(name, ' '), rest);
  const numbers = [
    ...[...plain.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(([said]) => ({ said, value: Number(said.replace(/,/g, '')) })),
    // "No one" is nobody, not a number.
    ...[...plain.replace(/\bno one\b/gi, ' ').matchAll(/[a-z]+/gi)].flatMap(([said]) => (IN_WORDS.has(said.toLowerCase()) ? [{ said, value: IN_WORDS.get(said.toLowerCase())! }] : [])),
  ];
  for (const said of new Set(numbers.filter((n) => !allowed.has(n.value)).map((n) => n.said))) problems.push(`It says ${said}, which is none of the figures`);
  const worked = plain.match(WORKED_OUT)?.[0];
  if (worked) problems.push(`It works out a number of its own: ${worked}`);

  const health = new Set([facts.rules.health, ...facts.figures.flatMap((f) => [f.health, ...(f.parts ?? []).map((p) => p.name), ...(f.objects ?? []).flatMap((o) => Object.values(o.state))]), ...Object.values(facts.about.state)].map((h) => h?.toLowerCase()));
  for (const [said, is] of HEALTHS) if (new RegExp(`\\b${said}\\b`, 'i').test(sentence) && !health.has(is) && !health.has(said) && !facts.rules.sentence.toLowerCase().includes(said)) problems.push(`It says ${said}, which no figure is`);
  return problems;
}
