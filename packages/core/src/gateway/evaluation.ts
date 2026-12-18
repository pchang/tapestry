/**
 * Running an asking skill's conversation with a stand-in person (spec/domain-studio.md, 5. The Evaluation Set): the person
 * is a model given only a person's notes, and the conversation goes through the gateway as a person's would, so the skill,
 * the checks on its proposal and the record are the platform's own. Browser-safe.
 */
import type { AskingTurn } from './asking';
import { GatewayError, type ConversationView, type Gateway, type Principal } from './gateway';

/** What the stand-in person is given: their notes, and the conversation so far, ending with the question to answer. */
export interface PersonRequest {
  notes: string;
  turns: AskingTurn[];
}

/** A model that stands in for a person, answering from their notes. Rejects when it fails. */
export interface PersonModel {
  readonly model: string;
  answer(request: PersonRequest): Promise<string>;
}

export interface TalkedThrough {
  /** Proposed: the skill proposed and the proposal passed its checks. No proposal: it reached the bound first. Failed: the conversation could not go on. */
  outcome: 'proposed' | 'no proposal' | 'failed';
  /** Why it failed. */
  reason?: string;
  /** How many answers the person gave. */
  answers: number;
  /** Every turn, oldest first. */
  turns: AskingTurn[];
  /** The proposed values, by input name. */
  values?: Record<string, string>;
  /** The model that held the conversation, as the provider reports it. */
  ranBy?: string;
}

/** The most answers a stand-in person gives before the run ends with no proposal. */
export const MOST_ANSWERS = 40;

const turnsOf = (view: ConversationView): AskingTurn[] => view.turns.map((t) => ({ speaker: t.speaker, text: t.text, ...(t.why ? { why: t.why } : {}) }));

/** Talks a method through on an object, the person answering each question from the notes, until the skill proposes. */
export async function talkThrough(gateway: Gateway, principal: Principal, object: string, method: string, person: PersonModel, notes: string, most = MOST_ANSWERS): Promise<TalkedThrough> {
  let view: ConversationView | undefined;
  let answers = 0;
  const failed = (error: unknown): TalkedThrough => ({
    outcome: 'failed',
    reason: error instanceof GatewayError ? error.reasons.join('; ') : error instanceof Error ? error.message : String(error),
    answers,
    turns: view ? turnsOf(view) : [],
  });
  try {
    view = await gateway.talk(principal, object, method);
    while (!view.proposal && answers < most) {
      const answer = (await person.answer({ notes, turns: turnsOf(view) })).trim();
      if (!answer) throw new Error('The stand-in person gave an empty answer');
      view = await gateway.answer(principal, view.conversation, answer);
      answers++;
    }
  } catch (error) {
    return failed(error);
  }
  if (!view.proposal) return { outcome: 'no proposal', answers, turns: turnsOf(view) };
  const ranBy = 'model' in view.proposal.ranBy ? view.proposal.ranBy.model : view.proposal.ranBy.procedure;
  return { outcome: 'proposed', answers, turns: turnsOf(view), values: Object.fromEntries(view.proposal.values.map((v) => [v.name, v.value])), ranBy };
}
