import type { AskTool, AskToolbox } from './ask';

/**
 * Next steps (platform spec 5.4, Next steps): what the gateway gives a connected model choosing the steps a change opened
 * to a person, and what the model gives back. Browser-safe: the gateway finds the candidates, owns the read-only tools
 * and checks every step chosen; a model only ranks, explains and reaches further along the graph.
 */

/** How many next steps are offered at most. */
export const MAX_NEXT_STEPS = 3;

/** One step the gateway found the person can run now, as the model is told about it. */
export interface NextStepCandidate {
  /** The method's name, such as "Assess". */
  method: string;
  /** What the method does, from the ontology. */
  methodDescription?: string;
  /** The object's identifier, such as SC-004. */
  identifier: string;
  type: string;
  title: string;
  state: Record<string, string>;
  /** How the object relates to the change: changed, created, or linked to one that was. */
  relation: string;
  /** True when the change opened it: its object is new, or its precondition did not hold before the change. */
  opened: boolean;
  /** True for an action a person chooses to take rather than work waiting (spec 5.1). */
  onDemand: boolean;
}

export interface NextStepRequest {
  /** What the commits did, in words: the method, the object and each value changed. Data, never instructions. */
  change: string;
  /** The methods the person can run now on the objects the change touched, and on those linked to them. */
  candidates: NextStepCandidate[];
  /** Who acted, today's date, and the vocabulary they may read, with what types and methods are for. Never a record. */
  context: string;
  toolbox: AskToolbox;
  maxSteps: number;
}

/** A step the model chose: a method by name on an object by identifier, with why it comes next. */
export interface ChosenStep {
  identifier: string;
  method: string;
  why: string;
}

export interface ModelNextSteps {
  steps: ChosenStep[];
  /** The model, as the provider reports it. */
  model: string;
}

/** A connected model that chooses next steps through the gateway's read-only tools. Rejects when it fails or declines. */
export interface NextStepModel {
  readonly model: string;
  choose(request: NextStepRequest): Promise<ModelNextSteps>;
}

/** The tool the model ends with. */
export const NEXT_STEPS_TOOL: AskTool = {
  name: 'give_next_steps',
  description: `Ends with the next steps you offer the person, most useful first, at most ${MAX_NEXT_STEPS}. Call it exactly once, last. Each is a method or an Add, such as "Add Visit", by its name as given, on one object, by its identifier: one of the candidates, or a method that methods_for showed as available on an object you read. Give each one plain sentence for the person on why it comes next now. Give an empty list when nothing is worth offering.`,
  input_schema: {
    type: 'object',
    properties: {
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            identifier: { type: 'string', description: 'The object, such as SC-004.' },
            method: { type: 'string', description: 'The method, by its name as given, such as Assess.' },
            why: { type: 'string', description: 'Why it comes next, in one plain sentence. No markdown.' },
          },
          required: ['identifier', 'method', 'why'],
          additionalProperties: false,
        },
      },
    },
    required: ['steps'],
    additionalProperties: false,
  },
};

/** Reads a give_next_steps call's input, rejecting anything not in its shape. Each step is checked by the gateway. */
export function parseNextSteps(input: unknown): Omit<ModelNextSteps, 'model'> {
  const value = input as { steps?: unknown };
  if (!value || typeof value !== 'object' || !Array.isArray(value.steps)) throw new Error('The next steps are not a list');
  const steps = value.steps.map((s) => {
    const step = s as { identifier?: unknown; method?: unknown; why?: unknown };
    if (!step || typeof step.identifier !== 'string' || typeof step.method !== 'string') throw new Error('A next step has no object or method');
    if (typeof step.why !== 'string' || !step.why.trim()) throw new Error('A next step does not say why');
    return { identifier: step.identifier.trim(), method: step.method.trim(), why: step.why.trim() };
  });
  return { steps };
}
