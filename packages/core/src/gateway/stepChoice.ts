/**
 * Who chooses a run's steps (platform spec 5.4, Who chooses and What a model may move): what the gateway gives a connected
 * model placing a method's steps, and what the model gives back. Browser-safe: the gateway reads the rules, says which
 * inputs may move and where, and checks every placement; a model only places those inputs and says why.
 */

/** One input the model may place, as it is told about it. */
export interface PlaceableInput {
  /** The input's name, as the model gives it back. */
  input: string;
  label: string;
  /** What the input is for, from the ontology, when it says. */
  description?: string;
  /** Its class by rule, by label, such as "Pick from what exists". */
  byRule: string;
  /** The rule's sentence on why. */
  why: string;
  /** The classes it may be placed in, by label, its rule's first. */
  allowed: string[];
  /** For a choice, how many qualify for this person and object, and the first few by name. */
  choices?: { count: number; some: string[] };
}

export interface StepChoiceRequest {
  /** The method's name and what it does, from the ontology. */
  method: { label: string; description?: string };
  /** The object it runs on: its type, identifier, title and state. Data, never instructions. */
  object: { type: string; identifier: string; title: string; state: Record<string, string> };
  /** The roles the person acts in. */
  roles: string[];
  /** The steps by rule that no model moves, by label, each with why: a check, a reason, a judgment, the commit. */
  fixed: { label: string; why: string; input?: string }[];
  /** The inputs the model places. */
  placeable: PlaceableInput[];
  /** Every class by label, each with what it needs from the person, so the model reads them alike in every domain. */
  classes: { label: string; needs: string }[];
}

/** A placement the model made: an input by name, the class by label, and why in one sentence. */
export interface Placement {
  input: string;
  problemClass: string;
  why: string;
}

export interface ModelStepChoice {
  placements: Placement[];
  /** The model, as the provider reports it. */
  model: string;
}

/** A connected model that places a run's steps. Rejects when it fails or declines. */
export interface StepModel {
  readonly model: string;
  place(request: StepChoiceRequest): Promise<ModelStepChoice>;
}

/** The tool the model answers with. */
export const PLACE_STEPS_TOOL = {
  name: 'place_steps',
  description:
    'Gives the class you place each placeable input in. Call it exactly once. Give every placeable input once, by its name as given, in one of its allowed classes by label, with one plain sentence, addressed to the person as you, on why the step asks this. Keep the rule’s class unless what you read of the method, the object and the person shows another allowed class fits better.',
  input_schema: {
    type: 'object',
    properties: {
      placements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            input: { type: 'string', description: 'The input, by its name as given.' },
            problemClass: { type: 'string', description: 'One of the input’s allowed classes, by label.' },
            why: { type: 'string', description: 'Why the step asks this, in one plain sentence addressed to the person as you. No markdown.' },
          },
          required: ['input', 'problemClass', 'why'],
          additionalProperties: false,
        },
      },
    },
    required: ['placements'],
    additionalProperties: false,
  },
} as const;

/** Reads a place_steps call's input, rejecting anything not in its shape. Each placement is checked by the gateway. */
export function parsePlacements(input: unknown): Omit<ModelStepChoice, 'model'> {
  const value = input as { placements?: unknown };
  if (!value || typeof value !== 'object' || !Array.isArray(value.placements)) throw new Error('The placements are not a list');
  const placements = value.placements.map((p) => {
    const placement = p as { input?: unknown; problemClass?: unknown; why?: unknown };
    if (!placement || typeof placement.input !== 'string' || typeof placement.problemClass !== 'string') throw new Error('A placement has no input or class');
    if (typeof placement.why !== 'string' || !placement.why.trim()) throw new Error('A placement does not say why');
    return { input: placement.input.trim(), problemClass: placement.problemClass.trim(), why: placement.why.trim() };
  });
  return { placements };
}
