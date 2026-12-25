import type { Store } from 'oxigraph';
import { ask, NS, select } from './ontology';

/**
 * Problem classes (platform spec 5.4, Problem classes and Recognizing a class). Each step a person takes in a method is of
 * one class, named by what the work needs from them. The steps are read from what the ontology says about the method, the
 * same way in every domain, in the order the person meets them: whether it can run, what they judge, what they give,
 * what they choose and why, who receives it, the commit, and how it ended. This is the choice by rule: what a world pinned
 * to the rules uses, and what a model's choices are checked against.
 */

export interface ProblemClass {
  problemClass: string;
  label: string;
}

/** The platform's problem classes, in the order of the platform spec's table. */
export function problemClasses(store: Store): ProblemClass[] {
  return select(store, `SELECT ?problemClass ?label WHERE { ?problemClass a p:ProblemClass ; rdfs:label ?label ; p:stepOrder ?order } ORDER BY ?order`).map(
    (r) => ({ problemClass: r.problemClass, label: r.label }),
  );
}

export const CLASS = {
  follows: `${NS.p}FollowsFromTheData`,
  goAhead: `${NS.p}GoAhead`,
  vouching: `${NS.p}Vouching`,
  noReturn: `${NS.p}PointOfNoReturn`,
  handingOver: `${NS.p}HandingOver`,
  missingFacts: `${NS.p}MissingFacts`,
  explainWhy: `${NS.p}ExplainWhy`,
  pick: `${NS.p}PickFromWhatExists`,
  weigh: `${NS.p}WeighAlternatives`,
  judge: `${NS.p}JudgeAProposal`,
  hard: `${NS.p}HardToPutInFields`,
} as const;

/** Where each kind of step falls in the order the person meets them. */
export type Slot = 'check' | 'proposal' | 'describe' | 'facts' | 'weigh' | 'pick' | 'draft' | 'why' | 'handOn' | 'commit' | 'ended';
const ORDER: Slot[] = ['check', 'proposal', 'describe', 'facts', 'weigh', 'pick', 'draft', 'why', 'handOn', 'commit', 'ended'];

/** Where an input's step falls once it is of a class: a moved input takes its new class's place. */
const SLOT_OF: Record<string, Slot> = {
  [CLASS.follows]: 'check',
  [CLASS.judge]: 'proposal',
  [CLASS.hard]: 'describe',
  [CLASS.missingFacts]: 'facts',
  [CLASS.weigh]: 'weigh',
  [CLASS.pick]: 'pick',
  [CLASS.explainWhy]: 'why',
};
export const slotOf = (problemClass: string): Slot => SLOT_OF[problemClass] ?? 'facts';

/**
 * The classes an input the ontology does not mark may move into from its rule's (platform spec 5.4, What a model may move):
 * none lets the method run without the person. Follows from the data, where only one qualifies, is added per run.
 */
const MOVES: Record<string, string[]> = {
  [CLASS.pick]: [CLASS.weigh],
  [CLASS.weigh]: [CLASS.pick],
  [CLASS.missingFacts]: [CLASS.hard],
  [CLASS.judge]: [CLASS.missingFacts],
  [CLASS.hard]: [CLASS.missingFacts],
};

/**
 * One slot of a method's steps by rule: what gives it, its class, the rule's sentence on why, and, for an input the
 * ontology does not mark, the classes it may move into. A fixed slot is always the rule's.
 */
export interface RuleSlot {
  slot: Slot;
  problemClass: string;
  why: string;
  /** The input it is for, by name, when an input gives it. */
  input?: string;
  /** True for an input that is an object or person to choose, so only one qualifying makes it follow from the data. */
  picks?: boolean;
  fixed: boolean;
  /** The classes it may be placed in, its rule's first. Only its rule's when fixed. */
  allowed: string[];
}

/** A step as the person meets it: its class, why, and the inputs it covers, by name. */
export interface Step extends ProblemClass {
  why: string;
  inputs: string[];
}

interface InputFacts {
  input: string;
  name: string;
  reason: boolean;
  judgment: boolean;
  actor: boolean;
  objectOf?: string;
  /** Proposed by a skill that serves the method; asking when that skill gathers it in a conversation. */
  proposed?: 'proposes' | 'asks';
}

const flag = (store: Store, subject: string, property: string) => ask(store, `ASK { <${subject}> p:${property} true }`);

function inputsOf(store: Store, method: string): InputFacts[] {
  return select(
    store,
    `SELECT ?input ?name ?objectOf (MAX(?asking) AS ?asks) (COUNT(?skill) AS ?skills) WHERE {
      <${method}> p:input ?input . ?input p:inputName ?name ; p:order ?order .
      OPTIONAL { ?input p:objectOf ?objectOf }
      OPTIONAL { ?skill a p:Skill ; p:serves <${method}> ; p:proposesInput ?input . BIND(EXISTS { ?skill p:asks true } AS ?asking) }
    } GROUP BY ?input ?name ?objectOf ?order ORDER BY ?order`,
  ).map((r) => ({
    input: r.input,
    name: r.name,
    reason: flag(store, r.input, 'isReason'),
    judgment: flag(store, r.input, 'personsJudgment'),
    actor: flag(store, r.input, 'isActor'),
    ...(r.objectOf ? { objectOf: r.objectOf } : {}),
    ...(Number(r.skills) > 0 ? { proposed: r.asks === 'true' ? ('asks' as const) : ('proposes' as const) } : {}),
  }));
}

/** The step an input gives by rule, with why, and whether a mark fixes it. An actor input of a method that hands over is the hand-over itself. */
function stepOfInput(i: InputFacts, appliesTo: string | undefined, handsOver: boolean): Omit<RuleSlot, 'allowed'> | undefined {
  const at = (problemClass: string, why: string, fixed = false, picks = false) => ({ slot: slotOf(problemClass), problemClass, why, input: i.name, fixed, ...(picks ? { picks } : {}) });
  // A reason or a judgment is the person's, whoever could propose it (platform spec 5.4, the floor).
  if (i.reason) return at(CLASS.explainWhy, 'It is your own reason, recorded with the change.', true);
  if (i.judgment) return at(CLASS.missingFacts, 'This judgment is yours to make.', true);
  if (i.actor && handsOver) return undefined;
  if (i.objectOf && i.objectOf === appliesTo) return at(CLASS.weigh, 'You choose among things of the same kind, whose differences matter.', false, true);
  if (i.proposed === 'asks') return at(CLASS.hard, 'A skill gathers it with you in a conversation.');
  if (i.proposed === 'proposes') return at(CLASS.judge, 'A skill proposes it for you to judge.');
  if (i.actor || i.objectOf) return at(CLASS.pick, 'The answer is something or someone that already exists.', false, true);
  return at(CLASS.missingFacts, 'Only you know it.');
}

/** The commit's class and why: a point of no return, vouching, the hand-over, or a go-ahead, in that order of precedence. */
function commitOf(store: Store, method: string, handsOver: boolean): [string, string] {
  if (flag(store, method, 'irreversible')) return [CLASS.noReturn, 'Its change cannot be undone.'];
  if (flag(store, method, 'requiresSignature')) return [CLASS.vouching, 'You sign for it.'];
  if (flag(store, method, 'attests')) return [CLASS.vouching, 'You attest that you checked.'];
  if (handsOver) return [CLASS.handingOver, 'It passes the work to someone else.'];
  return [CLASS.goAhead, 'You decide whether to go ahead.'];
}

/** A method's steps by rule as slots, in the order the person meets them (platform spec 5.4, Recognizing a class). */
export function ruleSlots(store: Store, method: string): RuleSlot[] {
  const appliesTo = select(store, `SELECT ?type WHERE { <${method}> p:appliesTo ?type }`)[0]?.type;
  const handsOver = flag(store, method, 'handsOver');
  const slots: Omit<RuleSlot, 'allowed'>[] = [];

  // A precondition over other objects, written as a query, is checked first; the method's own states are not a step, since
  // it is not offered until they hold.
  if (ask(store, `ASK { <${method}> p:precondition ?pre . ?pre sh:sparql ?q }`))
    slots.push({ slot: 'check', problemClass: CLASS.follows, why: 'Its rules over other records are checked before it runs.', fixed: true });
  for (const input of inputsOf(store, method)) {
    const step = stepOfInput(input, appliesTo, handsOver);
    if (step) slots.push(step);
  }
  // A draft for the person to review comes after the inputs it is drafted from: a method's own, or an asking skill's.
  if (flag(store, method, 'producesDraft') || ask(store, `ASK { ?skill a p:Skill ; p:serves <${method}> ; p:asks true }`))
    slots.push({ slot: 'draft', problemClass: CLASS.judge, why: 'A draft is made for you to review.', fixed: true });
  const [commit, why] = commitOf(store, method, handsOver);
  if (handsOver && commit !== CLASS.handingOver) slots.push({ slot: 'handOn', problemClass: CLASS.handingOver, why: 'It passes the work to someone else.', fixed: true });
  slots.push({ slot: 'commit', problemClass: commit, why, fixed: true });
  if (flag(store, method, 'runsInBackground'))
    slots.push({ slot: 'ended', problemClass: CLASS.follows, why: 'It runs on its own once started, and you are told how it ended.', fixed: true });
  return slots.map((s) => ({ ...s, allowed: s.fixed ? [s.problemClass] : [s.problemClass, ...(MOVES[s.problemClass] ?? [])] }));
}

/**
 * Slots, each placed in a class, as the steps the person meets: in order, two steps of one class in a row being one, as two
 * judgments are one form. A step's why is its first slot's.
 */
export function assemble(store: Store, placed: Pick<RuleSlot, 'slot' | 'problemClass' | 'why' | 'input'>[]): Step[] {
  const labels = new Map(problemClasses(store).map((c) => [c.problemClass, c.label]));
  const steps: Step[] = [];
  for (const slot of ORDER) {
    for (const s of placed.filter((p) => p.slot === slot)) {
      const last = steps.at(-1);
      if (last?.problemClass === s.problemClass) {
        if (s.input) last.inputs.push(s.input);
        continue;
      }
      steps.push({ problemClass: s.problemClass, label: labels.get(s.problemClass) ?? s.problemClass, why: s.why, inputs: s.input ? [s.input] : [] });
    }
  }
  return steps;
}

/** A method's steps by rule, each a problem class, in the order the person meets them (platform spec 5.4, Recognizing a class). */
export function stepsOf(store: Store, method: string): ProblemClass[] {
  return assemble(store, ruleSlots(store, method)).map(({ problemClass, label }) => ({ problemClass, label }));
}
