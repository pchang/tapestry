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

const CLASS = {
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
type Slot = 'check' | 'proposal' | 'describe' | 'facts' | 'weigh' | 'pick' | 'draft' | 'why' | 'handOn' | 'commit' | 'ended';
const ORDER: Slot[] = ['check', 'proposal', 'describe', 'facts', 'weigh', 'pick', 'draft', 'why', 'handOn', 'commit', 'ended'];

interface InputFacts {
  input: string;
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
    `SELECT ?input ?objectOf (MAX(?asking) AS ?asks) (COUNT(?skill) AS ?skills) WHERE {
      <${method}> p:input ?input .
      OPTIONAL { ?input p:objectOf ?objectOf }
      OPTIONAL { ?skill a p:Skill ; p:serves <${method}> ; p:proposesInput ?input . BIND(EXISTS { ?skill p:asks true } AS ?asking) }
    } GROUP BY ?input ?objectOf`,
  ).map((r) => ({
    input: r.input,
    reason: flag(store, r.input, 'isReason'),
    judgment: flag(store, r.input, 'personsJudgment'),
    actor: flag(store, r.input, 'isActor'),
    ...(r.objectOf ? { objectOf: r.objectOf } : {}),
    ...(Number(r.skills) > 0 ? { proposed: r.asks === 'true' ? ('asks' as const) : ('proposes' as const) } : {}),
  }));
}

/** The step an input gives, and where it falls. An actor input of a method that hands over is the hand-over itself. */
function stepOfInput(i: InputFacts, appliesTo: string | undefined, handsOver: boolean): [Slot, string] | undefined {
  // A reason or a judgment is the person's, whoever could propose it (platform spec 5.4, the floor).
  if (i.reason) return ['why', CLASS.explainWhy];
  if (i.judgment) return ['facts', CLASS.missingFacts];
  if (i.actor && handsOver) return undefined;
  if (i.objectOf && i.objectOf === appliesTo) return ['weigh', CLASS.weigh];
  if (i.proposed === 'asks') return ['describe', CLASS.hard];
  if (i.proposed === 'proposes') return ['proposal', CLASS.judge];
  if (i.actor || i.objectOf) return ['pick', CLASS.pick];
  return ['facts', CLASS.missingFacts];
}

/** The commit's class: a point of no return, vouching, the hand-over, or a go-ahead, in that order of precedence. */
function commitOf(store: Store, method: string, handsOver: boolean): string {
  if (flag(store, method, 'irreversible')) return CLASS.noReturn;
  if (flag(store, method, 'requiresSignature') || flag(store, method, 'attests')) return CLASS.vouching;
  if (handsOver) return CLASS.handingOver;
  return CLASS.goAhead;
}

/** A method's steps by rule, each a problem class, in the order the person meets them (platform spec 5.4, Recognizing a class). */
export function stepsOf(store: Store, method: string): ProblemClass[] {
  const appliesTo = select(store, `SELECT ?type WHERE { <${method}> p:appliesTo ?type }`)[0]?.type;
  const handsOver = flag(store, method, 'handsOver');
  const steps = new Map<Slot, Set<string>>();
  const add = (slot: Slot, problemClass: string) => steps.set(slot, (steps.get(slot) ?? new Set()).add(problemClass));

  // A precondition over other objects, written as a query, is checked first; the method's own states are not a step, since
  // it is not offered until they hold.
  if (ask(store, `ASK { <${method}> p:precondition ?pre . ?pre sh:sparql ?q }`)) add('check', CLASS.follows);
  for (const input of inputsOf(store, method)) {
    const step = stepOfInput(input, appliesTo, handsOver);
    if (step) add(...step);
  }
  // A draft for the person to review comes after the inputs it is drafted from: a method's own, or an asking skill's.
  if (flag(store, method, 'producesDraft') || ask(store, `ASK { ?skill a p:Skill ; p:serves <${method}> ; p:asks true }`)) add('draft', CLASS.judge);
  const commit = commitOf(store, method, handsOver);
  if (handsOver && commit !== CLASS.handingOver) add('handOn', CLASS.handingOver);
  add('commit', commit);
  if (flag(store, method, 'runsInBackground')) add('ended', CLASS.follows);

  const labels = new Map(problemClasses(store).map((c) => [c.problemClass, c.label]));
  const ordered: ProblemClass[] = [];
  for (const slot of ORDER) {
    for (const problemClass of steps.get(slot) ?? []) {
      // Two steps of one class in a row are one step, as two judgments are one form.
      if (ordered.at(-1)?.problemClass === problemClass) continue;
      ordered.push({ problemClass, label: labels.get(problemClass) ?? problemClass });
    }
  }
  return ordered;
}
