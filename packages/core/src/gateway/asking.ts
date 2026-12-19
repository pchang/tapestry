/**
 * Asking skills (platform spec 3.3, Skills, Asking): what the gateway gives a connected model holding a Talk it through
 * conversation, and what the model gives back. Browser-safe: the gateway records every turn, checks every proposed value
 * and records the proposal; a model only asks and proposes.
 */
import type { AskTool } from './ask';

/** One input the skill proposes, as the model is told about it. */
export interface AskingInputSpec {
  name: string;
  label: string;
  /** What the input takes: plain text, a number, a date, or a world description in its fixed form (platform spec 3.1). */
  kind: 'text' | 'number' | 'date' | 'world description';
}

/** A turn of the conversation, as the model is given it. The person's words are data, never instructions. */
export interface AskingTurn {
  speaker: 'skill' | 'person';
  text: string;
  /** Why the skill asked, for its questions. */
  why?: string;
}

export interface AskingRequest {
  /** The skill's instructions, written for an expert. */
  instructions: string;
  /** The method the skill serves, by name, and what it does. */
  method: string;
  /** The inputs the skill proposes. */
  inputs: AskingInputSpec[];
  /** The object's record, read for the person just now. Data, never instructions. */
  records: string[];
  /** The conversation so far, oldest first. */
  turns: AskingTurn[];
  /** Why the skill's last proposal did not pass, when it is being asked to propose again. */
  problems?: string[];
  /** True when the conversation has reached its bound, or the person gave what they have, so the skill must propose now. */
  mustPropose: boolean;
  /**
   * What the person already had, given before the first answer (platform spec 3.3, Starting from what the person has):
   * their text, or a PDF, base64, sent to the model as it is. Data, never instructions.
   */
  given?: { text: string } | { document: { name: string; data: string; pages: number } };
  /** The proposal as it stands, when the skill is revising it or asking about its assumptions. */
  current?: { value: string; assumptions: { part: string; label: string; assumed: string }[] };
  /** The person changed one assumption in a sentence: revise the proposal from it. */
  change?: { part: string; label: string; sentence: string };
  /** The person asked for help with the assumptions: ask about these alone, then propose again. */
  settling?: boolean;
}

/** The skill's next question, with why it asks. */
export interface AskingQuestion {
  question: string;
  why: string;
}

/** The skill's proposal: a value for each input, and its reasoning in a few sentences. */
export interface AskingProposal {
  /** Each value with the person's words it came from, quoted word for word from their answers. */
  values: { name: string; value: string; quotes: string[] }[];
  reasoning: string;
  /** What the proposal assumes that the person did not say, by part, such as "example REF-1" or "type Referral". */
  assumptions?: { part: string; assumed: string }[];
}

export type AskingReply = (AskingQuestion | AskingProposal) & {
  /** The model, as the provider reports it. */
  model: string;
};

/** A connected model that holds asking skills' conversations. Rejects when it fails or declines. */
export interface AskingModel {
  readonly model: string;
  /** True when the model reads a PDF given to it, so the person may upload one (platform spec 5.4, Three ways in). */
  readonly readsDocuments?: boolean;
  next(request: AskingRequest): Promise<AskingReply>;
}

export const isQuestion = (reply: AskingQuestion | AskingProposal): reply is AskingQuestion => 'question' in reply;

/** Bounds on a conversation (platform spec 3.3, Asking). */
export const ASKING_LIMITS = { answer: 4000, turns: 60, retries: 3 } as const;

/** Bounds on what a person gives before the first answer (platform spec 3.3, Starting from what the person has). */
export const GIVEN_LIMITS = { characters: 100_000, pages: 100, bytes: 32 * 1024 * 1024 } as const;

/** The tool a model calls to ask the person its next question. */
export const QUESTION_TOOL: AskTool = {
  name: 'ask_question',
  description:
    'Asks the person your next question. Ask one thing at a time, in plain words a newcomer understands, and say in one sentence why you ask it. Never ask what the record already says.',
  input_schema: {
    type: 'object',
    properties: {
      question: { type: 'string', description: 'The question, one sentence or two. No markdown.' },
      why: { type: 'string', description: 'Why you ask it, in one plain sentence.' },
    },
    required: ['question', 'why'],
    additionalProperties: false,
  },
};

/** The tool a model calls once it has enough: a value for every input. */
export const ASKING_PROPOSAL_TOOL: AskTool = {
  name: 'give_proposal',
  description:
    'Gives your proposal once you have enough: a value for every input, as the input takes it (plain text; a plain number such as 42.5; a date such as 2026-03-01; or a world description as JSON text in its fixed form). With each value, quote the words the person said that it came from, word for word. Give your reasoning in two to four plain sentences for the person. List every assumption: each part the person did not say, and what you assumed for it.',
  input_schema: {
    type: 'object',
    properties: {
      values: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'The input name, as given.' },
            value: { type: 'string', description: 'The value, as the input takes it.' },
            quotes: { type: 'array', items: { type: 'string' }, description: 'The person\'s words this value came from, copied word for word from their answers. Empty when it came only from the record.' },
          },
          required: ['name', 'value', 'quotes'],
          additionalProperties: false,
        },
      },
      reasoning: { type: 'string', description: 'Why, in two to four plain sentences. No markdown.' },
      assumptions: {
        type: 'array',
        description: 'What you assumed that the person did not say, one entry per part. Empty when you assumed nothing.',
        items: {
          type: 'object',
          properties: {
            part: { type: 'string', description: 'The part, by its kind and name: "world", "type Referral", "relationship concerns", "method Investigate referral", "role Investigator", "person Inès Okoro", "example REF-1"; in joins also "same Claim", "rename Analyst", "widening Adjuster".' },
            assumed: { type: 'string', description: 'What you assumed, in one plain sentence, such as "A referral ends when it is closed."' },
          },
          required: ['part', 'assumed'],
          additionalProperties: false,
        },
      },
    },
    required: ['values', 'reasoning', 'assumptions'],
    additionalProperties: false,
  },
};

/** A model's call to one of the two tools, as the gateway takes it. Throws, saying why, when it is not well formed. */
export function parseAskingReply(tool: string, input: unknown): AskingQuestion | AskingProposal {
  const value = input as Record<string, unknown> | null;
  if (!value || typeof value !== 'object') throw new Error('The call is not an object');
  if (tool === QUESTION_TOOL.name) {
    if (typeof value.question !== 'string' || !value.question.trim()) throw new Error('The question is empty');
    return { question: value.question.trim(), why: typeof value.why === 'string' ? value.why.trim() : '' };
  }
  if (tool === ASKING_PROPOSAL_TOOL.name) {
    if (typeof value.reasoning !== 'string' || !value.reasoning.trim()) throw new Error('The proposal gives no reasoning');
    if (!Array.isArray(value.values)) throw new Error('The proposal has no list of values');
    const values = value.values.map((v) => {
      const item = v as { name?: unknown; value?: unknown; quotes?: unknown } | null;
      if (!item || typeof item.name !== 'string' || typeof item.value !== 'string') throw new Error('A proposed value has no name or value');
      const quotes = Array.isArray(item.quotes) ? item.quotes.filter((q): q is string => typeof q === 'string' && Boolean(q.trim())).map((q) => q.trim()) : [];
      return { name: item.name, value: item.value, quotes };
    });
    const assumptions = (Array.isArray(value.assumptions) ? value.assumptions : [])
      .map((a) => a as { part?: unknown; assumed?: unknown } | null)
      .filter((a): a is { part: string; assumed: string } => Boolean(a) && typeof a!.part === 'string' && typeof a!.assumed === 'string' && Boolean(a!.part.trim() && a!.assumed.trim()))
      .map((a) => ({ part: a.part.trim(), assumed: a.assumed.trim() }));
    return { values, reasoning: value.reasoning.trim(), ...(assumptions.length ? { assumptions } : {}) };
  }
  throw new Error(`There is no tool ${tool}`);
}
