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
  /** True when the conversation has reached its bound, so the skill must propose now. */
  mustPropose: boolean;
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
}

export type AskingReply = (AskingQuestion | AskingProposal) & {
  /** The model, as the provider reports it. */
  model: string;
};

/** A connected model that holds asking skills' conversations. Rejects when it fails or declines. */
export interface AskingModel {
  readonly model: string;
  next(request: AskingRequest): Promise<AskingReply>;
}

export const isQuestion = (reply: AskingQuestion | AskingProposal): reply is AskingQuestion => 'question' in reply;

/** Bounds on a conversation (platform spec 3.3, Asking). */
export const ASKING_LIMITS = { answer: 4000, turns: 60, retries: 3 } as const;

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
    'Gives your proposal once you have enough: a value for every input, as the input takes it (plain text; a plain number such as 42.5; a date such as 2026-03-01; or a world description as JSON text in its fixed form). With each value, quote the words the person said that it came from, word for word. Give your reasoning in two to four plain sentences for the person.',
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
    },
    required: ['values', 'reasoning'],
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
    return { values, reasoning: value.reasoning.trim() };
  }
  throw new Error(`There is no tool ${tool}`);
}
