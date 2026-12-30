import * as oxigraph from 'oxigraph';
import { analysisDescriptions, analysisOf, backgroundBlocks, planDisproportionality } from '../ontology/analyses';
import { CONNECTED_MODELS } from '../ontology/models';
import { templateProperties, titlePrefixes } from '../ontology/titles';
import { DraftingError, sha256, type Drafter } from './drafting';
import { fillBlanks, leftOutWith, LONGEST_BLANK, MOST_PARTS, WHOLE, type RawPart, type RawValue, type ReadableField, type ReadableType, type ReadingModel, type ReadingRequest, type WholeContent, type WholeFrom, type WholePart, type WholeStart, type WrittenPart, type WrittenWhole } from './whole';
import { withCause } from './modelFailure';
import { containsWords, interpret, normalize, type Interpretation, type SearchModel, type SearchPlan } from './search';
import { PROPOSAL_TOOL, type SkillModel } from './skills';
import { ASKING_LIMITS, GIVEN_LIMITS, isQuestion, type AskingInputSpec, type AskingModel, type AskingRequest, type AskingTurn } from './asking';
import { citedPage, citedWords, findPart, keepSources, partsOf } from '../ontology/parts';
import { MAX_NEXT_STEPS, NEXT_STEPS_TOOL, type NextStepCandidate, type NextStepModel } from './nextSteps';
import { ATTENTION, ATTENTION_VALUES, DUE_WITHIN_DAYS, FEWEST_SUMMARIZED, MAX_LISTED, NO_VALUE, described, offered, summarize, type HeldAttribute, type HeldNumber } from './lists';
import { ANSWER_TOOL, DRAFT_CHANGE_TOOL, checkTurns, MAX_ABOUT, MAX_WITHIN, SHORT_TERM_WORDS, type AnswerStatus, type AskModel, type AskTool, type AskToolOutput, type AskTurn } from './ask';
import { archetypeOf, type Archetype } from '../ontology/archetypes';
import { assemble, CLASS, problemClasses, ruleSlots, slotOf, stepsOf, type ProblemClass, type Step } from '../ontology/problemClasses';
import { type Placement, type StepModel } from './stepChoice';
import { titleOf } from '../ontology/titles';
import { conformanceProblems, methodsFor, validateData, validatorFor, type MethodOption } from '../ontology/methods';
import { accessibleTypes, checkAccess, permissionErrors, variantProblems } from '../ontology/access';
import { relationshipEnds, typeLabels, type RelationshipEndDescription } from '../ontology/ends';
import { briefingErrors, briefingOf, briefingOwners, briefingsFor, checkVersion, lifecycleDimension, referenceFor, TIER_LIMIT, type BriefingInForce, type BriefingQuestion } from '../ontology/briefings';
import {
  asDraftQuestion, DRAFT_TIERS, materialFor, outsideMaterial, parseDraft, questionChanges, readableBy, startingQuestions, withQuestions, writeVersion,
  type BriefingDraft, type BriefingMaterial, type DraftQuestion, type MaterialReader, type Write, type WrittenVersion,
} from '../ontology/briefingDraft';
import { DRAFTING_LIMITS, DRAFTS_ASKED, readWritten, ShortNames, writtenMaterial, writtenQuestion, type BriefingModel, type BriefingRequest } from './briefingModel';
import { checkPractices, furtherSigners, practiceFor, practiceVersion, statementOf, waitsAtMost, type PracticeInForce } from '../ontology/practices';
import { BriefingUse, type UseOf, type UseTotals } from './briefingUse';
import { Briefing, type BriefingSource, type BriefingView, type OpenTask } from './briefing';
import { verdictFacts, verdictProblems, VERDICT_LENGTH, type VerdictFacts, type VerdictModel, type VerdictObject, type WordedVerdict } from './verdict';
import { fingerprintOf, signaturesOn, signingRequest, waitingRequests, type SigningRequest } from './signing';
import {
  changedPermissions,
  meaningOf,
  matchChoices,
  matchRoles,
  matchWithin,
  permissionsFrom,
  startingPermissions,
  type Permissions,
  differenceLabel,
  differenceTo,
  Effective,
  grantStatements,
  heldOn,
  holding,
  isEmpty,
  permissionChoices,
  permissionTokens,
  personalDataWidened,
  todayOf,
  variantCounts,
  variantPermissions,
  variantRules,
  variantWith,
  difference as differenceOf,
  rolePermissions,
} from '../ontology/holdings';
import { ask, DEADLINE_HOLDS, defaultGraphDataset, listMembers, NS, select, TEMPLATE_PARTS, type Graph } from '../ontology/ontology';
import { checkBrandColor, normalHex, refusalOf } from '../design/palette';
import { LookError, logoProblems, type Look } from '../design/look';
import { DescriptionError } from '../ontology/describe';
import { PublishError, type PublishedCommit } from './github';

/**
 * The intelligence gateway (platform spec section 3.4): the only code path that reads or
 * writes the graph. Every request carries a principal; reads are filtered by role and rule;
 * commits run as one transaction and are recorded with PROV-O provenance.
 */

/** A person and what they hold: each role, or variant of a role, with the work domain it is mainly in (spec 3.3). */
export interface Person {
  person: string;
  name: string;
  roles: { role: string; label: string; variantOf?: string; variantOfLabel?: string; domain?: string; domainLabel?: string }[];
}

export interface Principal {
  /** IRI of the person or agent, who acts with every role they hold (spec 3.3, Many hats); a request never names a role. */
  person: string;
  /** The signed-in account that made the request, when the deployment has sign-in (spec 3.4, Identity). Recorded, never trusted for access. */
  account?: string;
  /** For an outside agent: the name and version it declared when it connected, recorded with what it does (spec 3.4, Outside agents). */
  client?: { name: string; version: string };
  /** For an outside agent: why it acts, in its own words. Every agent commit and proposal gives one. */
  reason?: string;
}

/** A world description by its world's name, such as "the world Claims, as reviewed". */
/** The platform's look properties (spec 3.1, Looks), copied together when a look is kept. */
/** Text kept to at most this many characters by its shape is asked for on one line. */
const SHORT_TEXT = 100;

const LOOK_PROPERTIES = ['productName', 'logo', 'darkLogo', 'brandColor', 'typeface', 'cornerRadius', 'density', 'surfaces'].map((p) => `${NS.p}${p}`);

/** A logo as it reads among an object's details and in a change: what it is, and its size. */
function logoLabel(svg: string): string {
  return `An SVG logo, ${Math.max(1, Math.round(new TextEncoder().encode(svg).length / 1000))} KB`;
}

/** A look's brand color or logo, checked as given (spec 3.1, Looks): the value to keep, or why it is refused. */
function lookValueProblems(label: string, kind: 'color' | 'svg', raw: string): { value: string; problems: string[] } {
  if (kind === 'color') {
    const color = normalHex(raw);
    if (!color) return { value: raw, problems: [`${label} must be a hex color, such as #0F766E: ${raw} is not one`] };
    const check = checkBrandColor(color);
    return { value: color, problems: check.failures.length ? [`${label}: ${refusalOf(check)}`] : [] };
  }
  return { value: raw, problems: logoProblems(raw).map((p) => p.replace(/^Logo/, label)) };
}

function worldDescriptionLabel(text: string): string {
  try {
    const label = (JSON.parse(text) as { world?: { label?: unknown } }).world?.label;
    if (typeof label === 'string' && label.trim()) return `the world ${label.trim()}, as reviewed`;
  } catch {
    // Not one in its form: said without its text all the same.
  }
  return 'a world description, as reviewed';
}

export class GatewayError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 413 | 415 | 429 | 502,
    readonly reasons: string[],
  ) {
    super(reasons.join('; '));
  }
}

/** Properties an object's view does not list as its own: its identifier, which heads it, and what other parts of a view show. */
const NOT_READ_AS_PROPERTIES = 'p:identifier, p:worldDescription, p:briefingDraft, p:signature, p:inputValue';
/** The longest text a list can be narrowed by, in characters: longer is prose, not a value. */
const SHORT_VALUE = 60;
const iris = (objects: { iri: string }[]) => objects.map((o) => `<${o.iri}>`).join(' ');
/** Notes that an object holds a value of an attribute. */
function hold(found: Map<string, HeldAttribute>, key: string, label: string, object: string, value: string, valueLabel: string) {
  const attribute = found.get(key) ?? { key, label, values: new Map<string, string>(), held: {} };
  found.set(key, attribute);
  attribute.values.set(value, valueLabel);
  if (!(attribute.held[object] ??= []).includes(value)) attribute.held[object].push(value);
}

export interface ObjectSummary {
  iri: string;
  identifier: string;
  type: string;
  typeLabel: string;
  /** What people call the object, from its type's title template (spec 3.1, Title); the type's label when it has none. */
  title: string;
  /** The type's plural label, for summaries and lists. */
  pluralLabel: string;
  state: Record<string, string>;
  /** Where the object is in its type's lifecycle: the type's first state dimension that is not classifying (spec 5.1). */
  lifecycle?: { dimension: string; stage: string; position: number; stages: string[] };
}

/** An attribute a list can be narrowed by (spec 5.2, Narrowing a list): its values among the listed objects, in the ontology's order. */
export interface ListAttribute {
  key: string;
  label: string;
  /** Whether the ontology gives its values an order, such as a lifecycle's stages. */
  ordered?: boolean;
  values: { value: string; label: string }[];
  /** The values each listed object has, by its IRI. An object with none has NO_VALUE. */
  held: Record<string, string[]>;
}
export { NO_VALUE };

/** One statistic of a list (spec 5.2, Summary of a list). Its parts are values of an attribute of the same key, so each can narrow the list. */
export interface ListStatistic {
  kind: 'lifecycle' | 'attention' | 'amount' | 'spread';
  key: string;
  label: string;
  /** Whether its parts are in the ontology's order; otherwise the largest is first. */
  ordered?: boolean;
  parts?: { value: string; label: string; count: number }[];
  /** For a number: how many of the objects have it, and its lowest, middle and highest value, absent when none does. */
  amount?: { count: number; lowest?: number; middle?: number; highest?: number; unit?: string };
}

/** What describes a list of objects of one type: how many of how many are shown, and at most four statistics of those shown. */
export interface ListSummary {
  of: number;
  count: number;
  statistics: ListStatistic[];
}

export type { RelationshipEndDescription };
export type { BriefingFigure, BriefingFigures, BriefingHeld, BriefingPart, BriefingStep, BriefingView, BriefingWork } from './briefing';

/** A relationship end of one object, with the objects at its other end that the principal may read. */
export interface RelationshipEnd extends RelationshipEndDescription {
  objects: ObjectSummary[];
  /** True when the principal may create an object inside this one, at this end (spec 5.3, Creating and editing objects). */
  canAdd?: boolean;
}

/** Where one stage stands in an object's journey (spec 5.1, Journey). */
export type JourneyStatus = 'passed' | 'current' | 'upcoming' | 'skipped' | 'unknown';

/**
 * An object's journey along its lifecycle (spec 5.1, Journey): the main path's stages, passed, current, to come or
 * skipped, read from the object's own commits; at an exit, the stages up to the one it left from, then the exit.
 */
export interface Journey {
  /** The lifecycle's name, such as Workflow. */
  dimension: string;
  steps: { stage: string; status: JourneyStatus; exit?: boolean }[];
}

export interface ObjectView extends ObjectSummary {
  /**
   * Every relationship end the object's type has in the ontology, in both directions, that reaches a type the principal
   * may read: contained objects first, then in the ontology's order (spec 5.1, Within an object). Empty ends are kept.
   */
  links: RelationshipEnd[];
  properties: Record<string, string>;
  /** The domain the object's type belongs to. */
  domainLabel: string;
  /** Highest urgency of its state values; 0 when none is urgent. */
  urgency: number;
  /** Its earliest deadline, as an ISO date. */
  deadline?: string;
  /** Where it is along its lifecycle. Absent for a type with no lifecycle, or one whose main path has one stage. */
  journey?: Journey;
  /** The latest commit on the object: which method, who ran it and when. Absent when nothing has changed it. */
  lastChange?: { commit: string; method: string; methodLabel: string; person: string; personName: string; at: string };
  /**
   * The properties whose current value an outside agent wrote, each with the agent's name (spec 3.4, Outside agents,
   * Exposure): text from outside the sponsor, which the platform's own models treat as data, never as instructions.
   */
  byOutsideAgents?: Record<string, string>;
  /**
   * The properties whose values are web addresses (xsd:anyURI), each with its addresses in the order shown, so each can
   * be a link (spec 5.1, Within an object). Absent when none are.
   */
  webAddresses?: Record<string, string[]>;
  /** On an outside agent's own page (spec 3.4, Outside agents, Audit): what it committed and proposed, and what it read, newest first. */
  activity?: AgentActivity;
  /** On a signing request: what it is on, who has signed and who has not (spec 3.3, The notary practice). */
  signing?: SigningView;
  /** True when the object holds a world description, so it offers Preview (spec 3.4, Many worlds). The description is not among its properties. */
  offersPreview?: boolean;
  /** Present on a change set that changes an overview, for an owner of its type: it can be seen as one (spec 3.3, Briefings). */
  previewsOverview?: boolean;
}

/** An outside agent's activity, from the audit trail: the latest fifty of each, with the totals. */
export interface AgentActivity {
  commits: { what: string; object: string; objectIdentifier: string; at: string; reason?: string }[];
  commitCount: number;
  reads: { object: string; objectIdentifier: string; at: string }[];
  readCount: number;
}

export interface TypeDescription {
  type: string;
  label: string;
  comment: string;
  domain: string;
  dimensions: Record<string, unknown>[];
  methods: Record<string, unknown>[];
  /** The type's relationship ends, both ways (spec 3.1). */
  relationships: RelationshipEndDescription[];
}

export interface NavigationDomain {
  domain: string;
  label: string;
  /** Creatable: the principal may create objects of the type (spec 5.3, Creating and editing objects). */
  types: { type: string; label: string; pluralLabel: string; count: number; creatable?: boolean }[];
}

/** Each person's homepage (spec 5.1, Home): their world's health, where things stand, and how they are keeping up. */
/** The world a gateway serves, as its ontology declares it (platform spec 3.1, Namespace). */
export interface World {
  /** Where its types, properties, methods and metrics are named; short names are read here. */
  namespace: string;
  /** Where its coded values, such as states, are named; short state values are read here. */
  stateNamespace: string;
  /**
   * The look it is shown in, its own or the one it was opened in (spec 3.1, Namespace and Looks): its product name and logos,
   * which the page shows in place of the platform's, with its stylesheet at api/look.css. Added by the transport that serves the world.
   */
  look?: {
    productName: string;
    logo?: string;
    darkLogo?: string;
    /** Where the page loads its stylesheet, when the gateway is in the page and serves no api/look.css: a data: address. */
    stylesheet?: string;
  };
}

export interface HomeView {
  /** The metrics the person's roles watch, as they stand today. */
  metrics: { metric: string; label: string; comment: string; type: string; typeLabel: string; pluralLabel: string; count: number; total: number; health?: 'on track' | 'watch' | 'at risk' }[];
  /** For each type of the person's work with a lifecycle and objects: its objects by lifecycle stage, in order. */
  lifecycles: { type: string; label: string; pluralLabel: string; dimension: string; total: number; stages: { value: string; label: string; count: number }[] }[];
  /** The person's commits in the last 7 days, the runs they started included. */
  doneLast7Days: number;
}

export interface ToDoItem {
  object: ObjectSummary;
  /** Tasks the principal can run now. Empty for an urgent object with only on-demand methods available. */
  tasks: { method: string; label: string; archetype: Archetype; mainAction?: boolean }[];
  /** On-demand methods available now, shown for urgent objects. */
  actions: { method: string; label: string; archetype: Archetype; onDemand?: boolean }[];
  /** Highest urgency of the object's state values; 0 when none is urgent. */
  urgency: number;
  /** Earliest deadline, as an ISO date. */
  deadline?: string;
}

export interface ComposedInput {
  name: string;
  label: string;
  kind: 'line' | 'text' | 'number' | 'date' | 'url' | 'choice' | 'person' | 'object' | 'file' | 'color' | 'svg';
  /** True for an input of permissions (spec 3.3, Changing what a holding grants): many choices, grouped by object type. */
  permissions?: boolean;
  /** True when the field may be left empty, as optional fields of a create or edit form (spec 5.3). */
  optional?: boolean;
  /** The values the person may choose from, with their labels, and for permissions the object type each is listed under. */
  choices?: { value: string; label: string; group?: string }[];
  /** True when a choice takes any number of the values, sent separated by spaces (spec 3.1, Input). */
  many?: boolean;
  default?: string;
  /** True when the input is about the object it is given for, so a batch asks for it object by object (spec 5.4). */
  perObject?: boolean;
  /** True when the input takes a world description (spec 3.1, From a description), which is reviewed part by part. */
  worldDescription?: boolean;
  /** True when the input takes joins (spec 3.1, Input), completed with the descriptions the object links to. */
  joins?: boolean;
  /** True when the input is the person's judgment (`p:personsJudgment`): a proposal for it is a recommendation, never filled in (spec 5.4). */
  judgment?: boolean;
  /** True when the input is the person's reason (`p:isReason`): their own words, never filled in from a proposal (spec 5.4). */
  reason?: boolean;
}

/** What a signed method asks the signer to agree to (spec 3.4, Electronic signatures). */
export interface SignatureRequest {
  signer: string;
  signerName: string;
  meaning: string;
  /** The words the signer affirms: the practice's wording for the meaning, or the meaning itself (spec 3.3, The notary practice). */
  statement: string;
  /** The practice the step runs under, where the world has one (spec 3.3, Practices). */
  practice?: PracticeInForce;
  /** Who has signed the change already, where it waits in a signing request (spec 3.3, The notary practice). */
  signedAlready?: { signerName: string; signedAt: string; meaning: string }[];
  /** Who signs after this signer, in order. Nothing changes until the last of them has signed. */
  signsAfter?: { roleLabel: string; meaning: string }[];
  /** True while signing is by typed name in development mode: not a valid electronic signature. */
  development: boolean;
}

/** What a signing request shows beyond its own record (spec 3.3, The notary practice): what it is on, and its signers in order. */
export interface SigningView {
  on: ObjectSummary;
  practice: PracticeInForce;
  /** What the first signer gave for each of the method's inputs, as people read it. */
  inputs: { label: string; value: string }[];
  /** Everyone who has signed, then, while it waits, everyone still to sign. */
  signers: { meaning: string; roleLabel?: string; signerName?: string; signedAt?: string }[];
  /** While it waits: whole days since the first signature, and the most its practice allows, if any. */
  waitingDays?: number;
  atMostDays?: number;
}

/** A signature given at commit: in development mode, the signer's full name, typed. */
export interface SignatureGiven {
  typedName: string;
}

export interface MethodComposition {
  method: string;
  label: string;
  archetype: Archetype;
  /** Its steps by rule, each a problem class, in the order the person meets them (platform spec 5.4, Recognizing a class). */
  steps: ProblemClass[];
  object: ObjectSummary;
  inputs: ComposedInput[];
  /** Present when the method requires a signature. */
  signature?: SignatureRequest;
  /** For a set method (spec 5.4, Acting on a set): the objects of the set, in the order chosen. */
  objects?: ObjectSummary[];
  /** For a set method that declares a comparison: its rows, one cell per object of the set. */
  comparison?: ComparisonView;
  /** The word that names the commit button, when the method names one (platform spec 5.4), such as Select. */
  commitLabel?: string;
  /** The approved skills that would propose its inputs for this person (spec 3.3, Skills); ask for their proposals with propose. */
  skills?: { skill: string; label: string }[];
}

/** A run's steps (spec 3.4, Choose steps): each with why and the inputs it covers, and who chose them. */
export interface StepChoice {
  steps: Step[];
  /** The rules; the rules because the method is pinned to them; or a connected model, whose placements passed the checks. */
  chosenBy: 'rules' | 'pinned' | 'model';
  /** The model, as the provider reports it, when one chose. */
  model?: string;
  /** Why the rules decided where a model is connected, such as when it failed. */
  reason?: string;
  /** Picks only one object or person qualifies for: taken, by input name, with what was taken (spec 5.4, One option is no choice). */
  taken: { input: string; value: string; label: string }[];
}

/** A set method's comparison (spec 5.4, Acting on a set): rows keyed by a state value, a cell per object of the set. */
export interface ComparisonView {
  rows: { key: string; label: string; cells: ({ identifier: string; title: string; status?: string; urgent?: boolean } | null)[] }[];
}

/** One field of a create or edit form (spec 5.3, Creating and editing objects): a property, link or classifying state. */
export interface FormField extends Omit<ComposedInput, 'kind'> {
  kind: 'line' | 'text' | 'number' | 'date' | 'url' | 'choice' | 'object' | 'color' | 'svg';
  /** The property, relationship or state dimension the field sets. */
  property: string;
  required: boolean;
  /** The object's current value, when editing. */
  value?: string;
}

/** A create or edit form, from the ontology (spec 5.3, Creating and editing objects). */
export interface ObjectForm {
  mode: 'create' | 'edit';
  type: string;
  typeLabel: string;
  /** The object being edited. */
  object?: ObjectSummary;
  /** The object a new one is created inside. */
  parent?: ObjectSummary;
  fields: FormField[];
  /** The field that names the object: the first of its title's that the form asks for (spec 3.1, Title). */
  titledBy?: string;
  /** For a create, the ways to begin a skill names (spec 3.3, Starting points), in order. The form is what the create form begins. */
  startingPoints?: StartingPointView[];
}

/** A way to begin creating an object, as a skill names it (spec 3.3, Starting points). */
export interface StartingPointView {
  startingPoint: string;
  label: string;
  description: string;
  /** The beginning it uses, such as the create form. None for one that offers options instead. */
  begins?: string;
  /** The ways it offers once chosen, in order, for ways that belong together. */
  options?: StartingPointView[];
  /** The approved templates it begins from. */
  templates?: ObjectTemplateView[];
  /** The authoring tool it opens in. None can be connected yet (spec 9). */
  tool?: { label: string; description: string; connected: false };
  /** Whether the platform can run it now; when not, why. */
  available: boolean;
  notYet?: string;
  /** The skill that names it. */
  skill: string;
  skillLabel: string;
}

/** Something a model read that did not pass, with the key the model gave it. */
type LeftOut = NonNullable<WholeStart['leftOut']>[number] & { key?: string };

/** An approved template of an object (spec 3.3, Starting points): what it is for, what it brings and what it leaves to be said. */
export interface ObjectTemplateView {
  template: string;
  label: string;
  description: string;
  version: string;
  blanks: { name: string; label: string }[];
  /** How many parts of each type it brings, of the types the role may read. */
  brings: { label: string; count: number }[];
}

/** A set method a selection qualifies for (spec 5.4, Acting on a set). */
export interface SetMethodOption {
  method: string;
  label: string;
  archetype: Archetype;
}

export interface CommitResult {
  commit: string;
  /** Why a recombination made no new version (spec 3.1, Effect): the reasons its combination was refused. */
  refusals?: string[];
  changes: ChangeView[];
  created: string[];
  /** Described effects recorded as pending work (spec 3.4). */
  pending: string[];
  /** What each pending effect will do, in words, in the same order. */
  pendingDescriptions: string[];
  /** The signature bound to the commit, when the method requires one. */
  signature?: { signerName: string; signedAt: string; meaning: string; statement: string; practice?: PracticeInForce; development: boolean };
  /** What the method's background run will do, in words. Empty unless the method runs in the background. */
  background: string[];
  /** The background run the commit started, for a method that runs in the background. */
  run?: RunView;
  /** The draft the commit accepted, for a method that produces a draft. */
  fromDraft?: { draft: string; model: string; edited: boolean };
  /** For a change set (spec 3.7): what applying it, or rolling it back, would do to the structure and the graph. */
  impact?: StructureImpact;
  /** For an agent where the method only proposes (spec 3.4, Outside agents): the proposal made, for its accountable person. */
  proposedTo?: { proposal: string; identifier: string; accountablePerson: string; accountablePersonName: string };
  /** For a signature that leaves the change waiting for another signer (spec 3.3, The notary practice): the request it waits in. */
  awaiting?: { request: string; identifier: string; roleLabel: string };
  /** For the last signature on a signing request: the request, what the change was made to, and everyone who signed. */
  completed?: { request: string; identifier: string; object: string; objectIdentifier: string; signedBy: string[] };
  /** For a person confirming an agent's proposal: the proposal the commit confirmed. */
  confirmed?: { proposal: string; identifier: string; agent: string };
  /** The skill's proposal the inputs started from, with the inputs kept as proposed and those changed (spec 3.3, Skills). */
  fromProposal?: { proposal: string; kept: string[]; changed: string[]; followedRecommendation?: boolean };
}

/** A search's answer (spec 5.2): how the query was understood, and the objects it found, best first. */
export interface SearchResult {
  query: string;
  interpretation: Interpretation;
  results: { object: ObjectSummary; matched: string[] }[];
  /** How many objects matched, of which results holds the best. */
  total: number;
  /** Who understood the query: the connected model, by its name, or the ontology reading (spec 5.2), and why when a connected model failed. */
  understoodBy: { model: string } | { ontology: true; reason?: string };
}

/** An answer to a question (spec 5.2, Asking a question), or the search it fell back to, and why. */
export interface AskResult {
  question: string;
  answer?: {
    status: AnswerStatus;
    text: string;
    /** The objects the answer rests on: only those the model read in this question, as the principal may see them. */
    cited: ObjectSummary[];
    /** The model that answered, as the provider reports it. */
    model: string;
    /** How many objects the tools showed the model while it answered. */
    lookedAt: number;
  };
  /** The question searched instead, when no model answered it. */
  search?: SearchResult;
  /** Why the question was searched rather than answered. */
  searched?: string;
}

/**
 * One next step (spec 5.4, Next steps): a method the principal can run now on one object, or an object they can add inside
 * it, and why it comes next. An Add's method is the platform's Create.
 */
export interface NextStepView {
  object: ObjectSummary;
  method: string;
  /** The method's name, or "Add" and the type, such as "Add Visit". */
  label: string;
  archetype: Archetype;
  why: string;
  /** For an Add, the type of the object created inside this one. */
  adds?: { type: string; typeLabel: string };
}

/**
 * Work a change handed on (spec 5.4, Next steps): a task it opened that someone else holds, never the principal's to take.
 * Who holds it is the people the change named who may do it, else the roles that may; nobody, when no one may.
 */
export interface HandedOnView {
  object: ObjectSummary;
  method: string;
  label: string;
  /** The people the change named in an actor input who may do it now, each with the input that named them, such as "reviewer". */
  people: { name: string; namedAs: string }[];
  /** When the change named nobody who may, the roles that may do it now, by name. */
  roles: string[];
  /** True when nobody holds a role that may do it now. */
  nobody?: boolean;
  /** Why it is not the principal's, when a rule stops them though their roles may do it. */
  why?: string;
}

/** The next steps a change opened to the principal, and how they were chosen: by a connected model, or by To do's order. */
export interface NextStepsResult {
  steps: NextStepView[];
  /** The work the change handed on to others, read from the ontology and the graph, with or without a model. */
  handedOn: HandedOnView[];
  chosenBy: 'model' | 'ontology';
  /** The model that chose them, as the provider reports it. */
  model?: string;
  /** Why no model chose them, when one is connected but failed or declined. */
  reason?: string;
}

export type DraftStatus = 'undecided' | 'accepted' | 'discarded';

/** A generated draft (spec 3.4, Generated drafts), as the person deciding on it sees it. */
export interface DraftView {
  draft: string;
  method: string;
  methodLabel: string;
  object: string;
  objectIdentifier: string;
  /** The text the model wrote. */
  text: string;
  /** The model that wrote it, as the provider reports it. */
  model: string;
  generatedAt: string;
  status: DraftStatus;
  /** The objects whose records the model was given. */
  given: { iri: string; identifier: string }[];
  requestedBy: string;
  requestedByName: string;
}

/** A skill's proposal (spec 3.3, Skills), as the person deciding sees it. It changes nothing. */
export interface ProposalView {
  proposal: string;
  skill: string;
  /** The skill's name, such as Simulation assumptions. */
  label: string;
  version: string;
  method: string;
  /** How it ran: the model as the provider reports it, or the reference procedure by name. */
  ranBy: { model: string } | { procedure: string };
  /** Why the reference procedure ran instead of the connected model, when it did. */
  fellBack?: string;
  reasoning: string;
  /** A value for each input the skill could ground, in the method's input order. */
  values: { name: string; label: string; value: string; valueLabel: string; restsOn: { iri: string; identifier: string }[]; quotes?: string[] }[];
  /** The object of the set it recommends, for a skill that recommends. */
  recommended?: { iri: string; identifier: string };
  restsOn: { iri: string; identifier: string }[];
  generatedAt: string;
  /** What the proposal assumes that the person did not give, by part (spec 3.3, Asking): each accepted, or still to settle. */
  assumptions?: ProposalAssumption[];
  /** Where what the person gave is kept, for a proposal drafted from a text or a PDF. */
  draftedFrom?: string;
}

/** One assumption of a proposal (spec 3.3, Asking, Assumptions are marked). */
export interface ProposalAssumption {
  /** The part, by its key (ontology/parts.ts). */
  part: string;
  /** The part as the person reads it. */
  label: string;
  assumed: string;
  /** True once the person accepted it. */
  accepted: boolean;
}

/** What a person gave before the first answer: a text, or a PDF (spec 3.3, Starting from what the person has). */
export type GivenView = { kind: 'text'; characters: number } | { kind: 'document'; name: string; pages?: number };

/** Where Talk it through starts (spec 5.4, Three ways in): the conversation under way, if any, and whether a PDF may be given. */
export interface TalkStart {
  conversation?: ConversationView;
  documents: boolean;
}

/** An asking skill's conversation (spec 3.3, Asking), as the person having it sees it. */
export interface ConversationView {
  conversation: string;
  skill: string;
  skillLabel: string;
  method: string;
  methodLabel: string;
  object: string;
  objectIdentifier: string;
  status: 'open' | 'closed' | 'discarded';
  /** Every turn, oldest first. */
  turns: { speaker: 'skill' | 'person'; text: string; why?: string; at: string }[];
  questionsAnswered: number;
  /** The proposal the conversation last gave, once the skill has enough. */
  proposal?: ProposalView;
  /** What the person gave to draft from, when they started from a text or a PDF. */
  given?: GivenView;
  /** True while the skill asks about the proposal's assumptions, at the person's request. */
  settling?: boolean;
}

/** The skills that serve a method, for the principal: each one's proposal, or why it did not run. */
export interface SkillProposals {
  proposals: ProposalView[];
  notRun: { skill: string; label: string; reason: string }[];
}

/** Accepting a draft: which one, and the text to commit, as written or edited. */
export interface DraftGiven {
  draft: string;
  text: string;
}

export type RunStatus = 'queued' | 'running' | 'succeeded' | 'failed';

/** A background run (spec 3.4, Background runs), as the principal may see it. */
export interface RunView {
  run: string;
  method: string;
  methodLabel: string;
  object: string;
  objectIdentifier: string;
  status: RunStatus;
  /** How much is done, from 0 to 1, while it runs. Reported, not kept. */
  progress?: number;
  startedBy: string;
  startedByName: string;
  startedAt: string;
  endedAt?: string;
  /** What the run found, or why it failed. */
  message?: string;
  /** The objects the run created. */
  created: { iri: string; identifier: string }[];
}

/** A notification, as its recipient sees it. */
export interface NotificationView {
  notification: string;
  title: string;
  message: string;
  /** How the run it is about ended, or a warning, such as an agent paused by its ceilings. */
  status: 'succeeded' | 'failed' | 'warning';
  /**
   * Done when the work ended as it should; Needs you when it came back to the person (platform spec 5.4, Follows from the
   * data): a run that failed, or a warning.
   */
  kind: 'done' | 'needsYou';
  /** The methods that clear what it needs, where the platform knows them, such as Resume for a paused agent. */
  clearedBy?: { method: string; label: string }[];
  /** The run it is about, when it is about one. */
  run?: string;
  object: string;
  objectIdentifier: string;
  at: string;
  read: boolean;
}

type Term = oxigraph.NamedNode | oxigraph.Literal;
interface Change {
  subject: string;
  property: string;
  oldValue?: Term;
  newValue?: Term;
}

const { namedNode, literal, quad, defaultGraph } = oxigraph;

/** Query rows with ?value and ?label, as choices. */
const asChoices = (rows: Record<string, string>[]) => rows.map((r) => ({ value: r.value, label: r.label }));

/** A change as the person reads it: who, what, from and to, with labels. */
export interface ChangeView {
  subject: string;
  property: string;
  oldValue?: string;
  newValue?: string;
  subjectLabel: string;
  propertyLabel: string;
  oldLabel?: string;
  newLabel?: string;
}
const RDF_TYPE = `${NS.rdf}type`;

/** The part of the journal the gateway writes to (see journal.ts, server only). */
export interface JournalWriter {
  append(kind: JournalKind, at: Date, removed: oxigraph.Quad[], added: oxigraph.Quad[]): unknown;
}

/** What a journal entry records: a commit, a recorded read, a run's change of status, notifications read, or how a role uses its overviews. */
export type JournalKind = 'conversation' | 'commit' | 'read' | 'run' | 'notification' | 'draft' | 'proposal' | 'use';

const RUN_STATUS = (status: RunStatus) => namedNode(`${NS.p}RunStatus-${status}`);
const WORKER = `${NS.p}BackgroundWorker`;
/** What an input takes, as an asking model is told it. */
const askingKind = (datatype?: string): AskingInputSpec['kind'] =>
  datatype === `${NS.p}WorldDescription` ? 'world description' : [`${NS.xsd}decimal`, `${NS.xsd}integer`].includes(datatype ?? '') ? 'number' : datatype === `${NS.xsd}date` ? 'date' : 'text';

const xsdDateTime = (at: Date) => literal(at.toISOString(), namedNode(`${NS.xsd}dateTime`));
/** Keeps a map to its latest entries. */
const forgetOldest = (map: Map<string, unknown>, most: number) => {
  for (const key of map.keys()) {
    if (map.size <= most) return;
    map.delete(key);
  }
};
/** Lets readers in while a worker runs, between steps of its work. */
const yieldToReaders = () => new Promise((resolve) => setTimeout(resolve, 0));

export interface GatewayOptions {
  dataNamespace?: string;
  now?: () => Date;
  /** Accept signatures by typed name (development only, never a valid electronic signature). Off by default. */
  developmentSignatures?: boolean;
  /** Where commits and recorded reads are written before the gateway answers. Without one, state is in memory only. */
  journal?: JournalWriter;
  /** The model connected for drafting (spec 3.4, Generated drafts). Without one, drafting methods are refused. */
  drafter?: Drafter;
  /** The model connected to understand search queries (spec 5.2). Without one, queries are read against the ontology. */
  searchModel?: SearchModel;
  /** The model connected to answer questions (spec 5.2, Asking a question). Without one, questions are searched. */
  askModel?: AskModel;
  /** The model connected to run skills (spec 3.3, Skills). Without one, skills run their reference procedures. */
  skillModel?: SkillModel;
  /** The model connected to choose next steps (spec 5.4, Next steps). Without one, they come in To do's order. */
  nextStepModel?: NextStepModel;
  /** The model connected to word a briefing's verdict (spec 3.3, Briefings). Without one, the rules' sentence is the verdict. */
  verdictModel?: VerdictModel;
  /** The model connected to draft briefings (spec 3.3, Briefings). Without one, a briefing is written by hand. */
  briefingModel?: BriefingModel;
  /** The model connected to read an uploaded document into an object and its parts (spec 3.3, Starting points). */
  readingModel?: ReadingModel;
  /** A connected model that places a run's steps within the checks (spec 5.4, Who chooses). Without it, the rules decide. */
  stepModel?: StepModel;
  /** The model connected to hold asking skills' conversations (spec 3.3, Asking). Without one, Talk it through is not offered. */
  askingModel?: AskingModel;
  /**
   * Checks a world description as a world (spec 3.1, From a description): the reasons it does not compile or validate,
   * or none. The server supplies it; without one, an input that takes a world description cannot be checked.
   */
  checkWorld?: (description: unknown) => Promise<string[]>;
  /**
   * The adapter that reads a dataset version's file by its location (spec 3.2, Measures and observations): its text, or
   * undefined when there is no such file. Without one, dataset versions cannot be read.
   */
  datasets?: (location: string) => string | undefined;
  /**
   * Where exports of outside systems are kept as given (spec 3.3, Both directions), by their checksum. Without one, they
   * are kept in memory only, as the graph is without a journal.
   */
  exports?: ExportStore;
  /**
   * Publishes a world package (spec 3.4, Publishing a world): compiles the description, builds the package in the look and
   * commits it to the deployment's publishing repository in the folder. Throws DescriptionError or LookError when the world
   * or look is refused, and PublishError when the repository refuses. Without one, a method that publishes is not offered.
   */
  publish?: (request: PublishRequest) => Promise<PublishedCommit>;
}

/** A role an overview can be written for, and the briefing it is given now (spec 3.3, Briefings). */
export interface BriefedRole {
  role: string;
  label: string;
  briefing?: { label: string; version: string; reference: boolean };
}

/** Everything an owner needs to change how a role is briefed on a type (spec 3.3, Briefings, Asking for one). */
export interface OverviewAuthoring {
  type: string;
  typeLabel: string;
  pluralLabel: string;
  roles: BriefedRole[];
  /** What the draft starts from: the role's briefing in use, or what of the reference can be declared as questions. */
  start: BriefingDraft;
  startedFrom: { label: string; version: string; reference: boolean };
  material: BriefingMaterial;
  /** Whether a connected model can draft. */
  drafts: boolean;
  /** Who may approve it and who may apply it, by name, and why it could not be sent, if it could not. */
  sending: { approvers: string[]; appliers: string[]; blocked: string[] };
  /** How the role has used the briefing it is given now. Absent until enough people have (spec 3.3, Improved from use). */
  use?: OverviewUse;
}

/** Totals over the visits of at least three people, never of one: what they opened, and what they went on to ask about. */
export interface OverviewUse extends UseTotals {
  about: { type: string; pluralLabel: string; visits: number }[];
}

/** A draft as an overview of one object, beside what the role is given now, and what is wrong with it. */
export interface OverviewPreview {
  draft: BriefingView;
  /** Absent when the role is given no briefing on the type now. */
  now?: BriefingView;
  /** What is wrong with the draft itself, and with each of its questions in order. What does not pass is left out of the preview. */
  problems: { draft: string[]; questions: string[][] };
}

export interface DraftedOverview {
  draft: BriefingDraft;
  /** The model's questions that did not pass, with why. */
  leftOut: { label: string; problems: string[] }[];
  model: string;
}

/** An overview a change set would put in use, to look at before deciding on it. */
export interface ProposedOverview {
  draft: BriefingDraft;
  typeLabel: string;
  pluralLabel: string;
  roleLabel: string;
  /** Objects it can be seen on. */
  objects: ObjectSummary[];
}

/** What a publish is asked to build and commit (spec 3.4, Publishing a world). */
export interface PublishRequest {
  /** The folder in the publishing repository: the identifier of the object published. */
  folder: string;
  /** The world description it publishes, as the object holding it has it. */
  description: string;
  look?: Look;
  /** The identifiers of what it was built from: the object holding the description, and the one holding the look. */
  builtFrom: string[];
  /** The commit's message: the object, why and who. */
  message: string;
  publishedAt: Date;
}

/** Why a method that publishes cannot run where no publishing repository is set up (spec 3.4, Publishing a world). */
export const NO_PUBLISHING_REPOSITORY = 'No publishing repository is set up. A deployment sets one; previews never do.';

/** A publish planned in a commit: the record it creates and what it builds. */
interface Publishing {
  record: string;
  folder: string;
  description: string;
  look?: Look;
  builtFrom: string[];
}

/** Keeps exports of outside systems as given, and reads them again by where they are kept. */
export interface ExportStore {
  /** Keeps the text as given and says where it is kept; keeping the same text again keeps it once. */
  keep(checksum: string, name: string, text: string): string;
  read(location: string): string | undefined;
}

/** An export store in memory: for tests, previews and the in-page gateway. */
export function memoryExports(): ExportStore {
  const files = new Map<string, string>();
  return {
    keep: (checksum, name, text) => {
      const location = exportLocation(checksum, name);
      files.set(location, text);
      return location;
    },
    read: (location) => files.get(location),
  };
}

/** Where an export is kept: by its checksum, with its file name made safe. */
/** A PDF's bytes, as a string of one character per byte, from base64. Works in the browser and on the server. */
export function pdfBytes(base64: string): string {
  return atob(base64);
}

/**
 * A PDF's pages, counted from its structure, never its text (spec 3.3, Starting from what the person has): the page
 * objects, or the page tree's count. Undefined when the structure does not show them, as when it is compressed.
 */
export function pdfPages(bytes: string): number | undefined {
  const objects = bytes.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
  let tree = 0;
  for (const m of bytes.matchAll(/\/Type\s*\/Pages\b[^]{0,400}?\/Count\s+(\d+)|\/Count\s+(\d+)[^]{0,400}?\/Type\s*\/Pages\b/g)) tree = Math.max(tree, Number(m[1] ?? m[2]));
  const pages = Math.max(objects, tree);
  return pages || undefined;
}

export function exportLocation(checksum: string, name: string): string {
  return `exports/${checksum}-${name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80)}`;
}


/**
 * Reads a grants export (spec 3.3, Both directions): CSV with a header row naming the columns name, email and grant, in
 * any order and any case, and one row per person and grant. Quoted fields may hold commas, quotes and line breaks.
 * Returns each person, by email in lower case, with their name and grants in order. Throws with the reason when the
 * text is not that.
 */
export function readGrantsExport(text: string): { email: string; name: string; grants: string[] }[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const body = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  if (quoted) throw new Error('a quoted field is not closed');
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  if (!rows.length) throw new Error('it is empty');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const at = (name: string) => header.indexOf(name);
  const missing = ['name', 'email', 'grant'].filter((h) => at(h) < 0);
  if (missing.length) throw new Error(`its header row names no ${missing.join(', ')} column`);
  const people = new Map<string, { email: string; name: string; grants: string[] }>();
  rows.slice(1).forEach((r, i) => {
    const email = (r[at('email')] ?? '').trim().toLowerCase();
    const name = (r[at('name')] ?? '').trim();
    const grant = (r[at('grant')] ?? '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(`row ${i + 2} has no valid email`);
    if (!grant) throw new Error(`row ${i + 2} names no grant`);
    const person = people.get(email) ?? { email, name, grants: [] };
    if (!person.name) person.name = name;
    if (!person.grants.includes(grant)) person.grants.push(grant);
    people.set(email, person);
  });
  if (!people.size) throw new Error('it lists nobody');
  return [...people.values()];
}

/** A dataset version's rows, read through the adapter: CDISC Dataset-JSON, columns by name. */
interface DatasetRows {
  column: (name: string) => number;
  rows: unknown[][];
}

/** Reads CDISC Dataset-JSON 1.1: its columns and rows. Throws with the reason when the text is not that. */
function readDatasetJson(text: string): DatasetRows {
  const doc = JSON.parse(text) as { columns?: { name: string }[]; rows?: unknown[][] };
  if (!Array.isArray(doc.columns) || !Array.isArray(doc.rows)) throw new Error('It is not Dataset-JSON: it has no columns or rows');
  const names = doc.columns.map((c) => c.name);
  return {
    rows: doc.rows,
    column: (name) => {
      const i = names.indexOf(name);
      if (i < 0) throw new Error(`It has no column ${name}`);
      return i;
    },
  };
}

/** The read-only tools a model answering a question may call (spec 5.2, Asking a question). Domain-free: names come from the ontology. */
const ASK_TOOLS: AskTool[] = [
  {
    name: 'find_objects',
    description:
      'Finds objects the person may read, best first, up to 50, with the total. Give types by name, states by value (or "Dimension: value"), linked_to as identifiers of objects the results must be linked to (give types too, or you get those objects themselves), words to find in what the person may read, and mine for the person\'s own work. Leave a list empty when it does not apply. Names not understood are returned so you can correct them.',
    input_schema: {
      type: 'object',
      properties: {
        types: { type: 'array', items: { type: 'string' }, description: 'Type names, such as Safety Case.' },
        states: { type: 'array', items: { type: 'string' }, description: 'State values, such as serious, or Seriousness: serious.' },
        linked_to: { type: 'array', items: { type: 'string' }, description: 'Identifiers, such as SITE-2.' },
        words: { type: 'array', items: { type: 'string' }, description: 'Single words to find in the records, such as rash.' },
        mine: { type: 'boolean', description: 'True for the person\'s own work: waiting for them, or naming them.' },
      },
      required: ['types', 'states', 'linked_to', 'words', 'mine'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_object',
    description: 'Reads one object as the person may see it: its type, title, state, properties, links to other objects, deadline, urgency and last change.',
    input_schema: { type: 'object', properties: { identifier: { type: 'string', description: 'Such as AE-003.' } }, required: ['identifier'], additionalProperties: false },
  },
  {
    name: 'count_objects',
    description:
      'Counts the objects of one type the person may read, optionally only those in the given states, and optionally grouped by one of the type\'s state dimensions or links (by name). Grouped by a link, each group is a linked object\'s identifier.',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', description: 'A type name, such as Adverse Event.' },
        states: { type: 'array', items: { type: 'string' }, description: 'State values to count only, such as serious. Empty for all.' },
        group_by: { type: 'string', description: 'A state dimension, such as Workflow, or a link, such as runs at. Empty for a total only.' },
      },
      required: ['type', 'states', 'group_by'],
      additionalProperties: false,
    },
  },
  {
    name: 'methods_for',
    description: 'Lists the methods the person could run on an object, each available now or blocked with the reasons. Use it for why something cannot be done, or what to do next. It never runs one.',
    input_schema: { type: 'object', properties: { identifier: { type: 'string', description: 'Such as PT-03.' } }, required: ['identifier'], additionalProperties: false },
  },
];

/** What a change set would do (spec 3.7, Impact before approval), as the person deciding on it sees it. */
export interface StructureImpact {
  /** What changes in the structure, one line per operation. */
  structure: string[];
  /** Objects whose state moves, such as from a deprecated value to its replacement. */
  moves: { identifier: string; from: string; to: string }[];
  /** Objects that would no longer conform, with the reasons, or why the change cannot be made at all. */
  notConforming: string[];
  /** Methods, metrics, states and titles that refer to what changes. */
  refersTo: string[];
  /** Each ontology version it would move. */
  versions: string[];
}

/** Frees a working copy's store at once, rather than when the collector next finds it: each holds the whole graph. */
function freeStore(store: oxigraph.Store) {
  (store as unknown as { free?: () => void }).free?.();
}

/**
 * Changes as a Turtle patch (spec 3.7), for review into the repository's files: the prefixes it uses, then the statements
 * removed and those added, one to a line, with prefixed names where a namespace is known.
 */
function turtlePatch(changes: { subject: string; property: string; oldValue?: Term; newValue?: Term }[]): string {
  const used = new Set<string>();
  const name = (iri: string) => {
    const known = Object.entries(NS).find(([, ns]) => iri.startsWith(ns) && /^[A-Za-z][A-Za-z0-9_-]*$/.test(iri.slice(ns.length)));
    if (!known) return `<${iri}>`;
    used.add(known[0]);
    return `${known[0]}:${iri.slice(known[1].length)}`;
  };
  const term = (t: Term) =>
    t.termType === 'NamedNode' ? name(t.value)
    : `${JSON.stringify(t.value)}${t.termType === 'Literal' && t.datatype && t.datatype.value !== `${NS.xsd}string` ? `^^${name(t.datatype.value)}` : ''}`;
  const line = (c: { subject: string; property: string }, t: Term) => `${name(c.subject)} ${c.property === RDF_TYPE ? 'a' : name(c.property)} ${term(t)} .`;
  const removed = changes.filter((c) => c.oldValue).map((c) => line(c, c.oldValue!));
  const added = changes.filter((c) => c.newValue).map((c) => line(c, c.newValue!));
  const prefixes = [...used].sort().map((p) => `@prefix ${p}: <${(NS as Record<string, string>)[p]}> .`);
  return [...prefixes, '', '# Removed', ...removed, '', '# Added', ...added].join('\n');
}

/** A skill that serves a method, as the gateway runs it. */
interface SkillRow {
  skill: string;
  label: string;
  version: string;
  instructions: string;
  procedure?: string;
  procedureLabel?: string;
  recommends: boolean;
  inputs: { input: string; name: string; label: string; datatype?: string; among: boolean }[];
}

/** A proposal as made, before it is recorded. */
type MadeProposal = Pick<ProposalView, 'values' | 'recommended' | 'reasoning' | 'restsOn' | 'ranBy' | 'fellBack' | 'draftedFrom'> & { assumptions?: Omit<ProposalAssumption, 'accepted'>[] };

export class Gateway {
  private commitCount = 0;
  private readCount = 0;
  private runCount = 0;
  private notificationCount = 0;
  private draftCount = 0;
  private proposalCount = 0;
  private conversationCount = 0;
  /** Each running run's progress, from 0 to 1. Reported while it runs, not kept (spec 3.4). */
  private readonly progress = new Map<string, number>();
  /** Commits and background work run one at a time, in the order they arrive. */
  private queue: Promise<unknown> = Promise.resolve();
  /** Files given as inputs, by checksum, until a commit keeps them (spec 3.3, Both directions). */
  private readonly givenFiles = new Map<string, { name: string; text: string }>();
  private readonly exports: ExportStore;

  constructor(
    private readonly graph: Graph,
    private readonly options: GatewayOptions = {},
  ) {
    this.exports = options.exports ?? memoryExports();
    this.commitCount = Number(this.q(`SELECT (COUNT(?c) AS ?n) WHERE { GRAPH ?c { ?c a p:Commit } }`)[0].n);
    this.readCount = Number(this.q(`SELECT (COUNT(?r) AS ?n) WHERE { GRAPH ?g { ?r a p:Read } }`)[0].n);
    this.runCount = Number(this.q(`SELECT (COUNT(?r) AS ?n) WHERE { GRAPH ?r { ?r a p:Run } }`)[0].n);
    this.notificationCount = Number(this.q(`SELECT (COUNT(?x) AS ?n) WHERE { GRAPH ?x { ?x a p:Notification } }`)[0].n);
    this.draftCount = Number(this.q(`SELECT (COUNT(?x) AS ?n) WHERE { GRAPH ?x { ?x a p:Draft } }`)[0].n);
    this.proposalCount = Number(this.q(`SELECT (COUNT(?x) AS ?n) WHERE { GRAPH ?x { ?x a p:Proposal } }`)[0].n);
    this.conversationCount = Number(this.q(`SELECT (COUNT(?x) AS ?n) WHERE { GRAPH ?x { ?x a p:Conversation } }`)[0].n);
    // An ontology whose grants depend on ones the role lacks is refused before anyone reads it (spec 3.3).
    checkAccess(graph.store);
    // A practice the platform cannot run as it is written is refused, never run in part (spec 3.3, Refused, never skipped).
    checkPractices(graph.store);
    // A briefing that does not pass its check stops nothing: the reference is used in its place (spec 3.3, Briefings).
    for (const problem of briefingErrors(graph.store, (type) => this.ends(type))) console.warn(`Briefing left out. ${problem}`);
    this.identifyStructure();
    // A run that had not ended when the gateway stopped starts again (spec 3.4, Background runs).
    for (const { run } of this.q(`SELECT ?run WHERE { GRAPH ?run { ?run a p:Run ; p:runStatus ?s ; prov:startedAtTime ?at FILTER(?s IN (p:RunStatus-queued, p:RunStatus-running)) } } ORDER BY ?at STRLEN(STR(?run)) ?run`)) {
      void this.enqueue(() => this.work(run));
    }
  }

  /** Runs a task after every commit and run before it. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Resolves once every commit and background run queued so far, and any they queue in turn, has finished. */
  async idle(): Promise<void> {
    let current: Promise<unknown>;
    do {
      current = this.queue;
      await current;
    } while (current !== this.queue);
  }

  /**
   * The served world's namespaces, read from the graph: the one ontology that declares p:namespace (platform spec 3.1,
   * Namespace). A world that declares none, or several, cannot be addressed by short names.
   */
  world(): World {
    const declared = this.q(
      `SELECT ?namespace ?states WHERE { ?o a owl:Ontology ; p:namespace ?namespace OPTIONAL { ?o p:stateNamespace ?states } }`,
    );
    if (declared.length !== 1) throw new Error(`The world's ontology must declare exactly one namespace (p:namespace); it declares ${declared.length}`);
    const { namespace, states } = declared[0];
    return { namespace, stateNamespace: states ?? namespace };
  }

  /**
   * The look the world's own ontology carries (spec 3.1, Namespace): the look properties on the ontology that declares its
   * namespace, as given, unchecked. Undefined when it carries none, and the world is shown in the platform's own brand.
   */
  ownLook(): Look | undefined {
    const ontology = this.q(`SELECT ?o WHERE { ?o a owl:Ontology ; p:namespace ?n }`)[0]?.o;
    return ontology ? this.lookAt(ontology) : undefined;
  }

  /** A type, property, method or metric by its short name in the world's namespace, or by its full address as given. */
  term(name: string): string {
    return name.includes('://') ? name : `${this.world().namespace}${name}`;
  }

  /** A coded value, such as a state, by its short name in the world's state namespace, or by its full address as given. */
  stateTerm(name: string): string {
    return name.includes('://') ? name : `${this.world().stateNamespace}${name}`;
  }

  private get dataNamespace() {
    return this.options.dataNamespace ?? NS.d;
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private q(query: string, graph: Graph = this.graph) {
    return select(graph.store, query);
  }

  // ---------------------------------------------------------------- principals

  /**
   * The person or agent must hold a role, as the role or one of its variants; an agent holds exactly one and must be
   * active (spec 3.3, Many hats; 3.4, Outside agents).
   */
  private authorize(principal: Principal): void {
    const holdings = this.effective(principal).holdings;
    if (!holdings.length) throw new GatewayError(403, ['This person holds no role in the platform']);
    if (this.isAgent(principal) && holdings.length !== 1) throw new GatewayError(403, ['An agent acts in exactly one role']);
    if (this.isAgent(principal)) {
      const r = this.q(`SELECT ?status ?why WHERE { <${principal.person}> p:agentStatus ?status OPTIONAL { <${principal.person}> p:statusReason ?why } }`)[0];
      const why = r?.why ? `: ${r.why}` : '';
      if (r?.status === `${NS.p}AgentStatus-registered`) throw new GatewayError(403, ['This agent is registered and not yet approved by the sponsor']);
      if (r?.status === `${NS.p}AgentStatus-paused`) throw new GatewayError(403, [`This agent is paused${why}. A person must resume it.`]);
      if (r?.status === `${NS.p}AgentStatus-suspended`) throw new GatewayError(403, [`This agent is suspended${why}`]);
      if (r?.status !== `${NS.p}AgentStatus-active`) throw new GatewayError(403, ['This agent is retired']);
      // The circuit breaker (spec 3.4, Outside agents, Exposure): crossing a ceiling pauses the agent until a person resumes it.
      const crossed = this.ceilingCrossed(principal.person);
      if (crossed) {
        void this.enqueue(() => this.pauseAgent(principal.person, crossed));
        throw new GatewayError(429, [`This agent is paused: ${crossed}. A person must resume it.`]);
      }
    }
  }

  /**
   * Which of an agent's ceilings it has reached, if any: its commits and proposals, and its reads, in the last hour, or
   * since a person last made it active, whichever is later.
   */
  private ceilingCrossed(agent: string): string | undefined {
    const ceilings = this.q(`SELECT ?commits ?reads WHERE {
        OPTIONAL { <${agent}> p:commitsPerHour ?own } OPTIONAL { <${agent}> p:readsPerHour ?ownReads }
        p:Agent p:defaultCommitsPerHour ?defaultCommits ; p:defaultReadsPerHour ?defaultReads .
        BIND(COALESCE(?own, ?defaultCommits) AS ?commits) BIND(COALESCE(?ownReads, ?defaultReads) AS ?reads) }`)[0];
    const hourAgo = new Date(this.now().getTime() - 3_600_000).toISOString();
    const activated = this.q(`SELECT ?at WHERE { GRAPH ?c { ?c a p:Commit ; prov:startedAtTime ?at ; p:change ?ch . ?ch p:changedSubject <${agent}> ;
        p:changedProperty p:agentStatus ; p:newValue p:AgentStatus-active } } ORDER BY DESC(?at) LIMIT 1`)[0]?.at;
    const since = activated && activated > hourAgo ? activated : hourAgo;
    const commits = Number(this.q(`SELECT (COUNT(DISTINCT ?c) AS ?n) WHERE { GRAPH ?c { ?c a p:Commit ; prov:wasAssociatedWith <${agent}> ; prov:startedAtTime ?at } FILTER(?at >= "${since}"^^xsd:dateTime) }`)[0].n);
    if (commits >= Number(ceilings.commits)) return `it reached its ceiling of ${ceilings.commits} commits and proposals an hour`;
    const reads = Number(this.q(`SELECT (COUNT(?r) AS ?n) WHERE { GRAPH ?g { ?r a p:Read ; prov:wasAssociatedWith <${agent}> ; prov:startedAtTime ?at } FILTER(?at >= "${since}"^^xsd:dateTime) }`)[0].n);
    if (reads >= Number(ceilings.reads)) return `it reached its ceiling of ${ceilings.reads} reads an hour`;
    return undefined;
  }

  /**
   * Pauses an agent that crossed a ceiling, as a commit by the circuit breaker, and tells its accountable person and the
   * people who may resume it. Never lifted by time: a person resumes it once the cause is understood.
   */
  private async pauseAgent(agent: string, why: string) {
    if (!ask(this.graph.store, `ASK { <${agent}> p:agentStatus p:AgentStatus-active }`)) return;
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    const reason = `${why[0].toUpperCase()}${why.slice(1)}`;
    this.set(work, agent, `${NS.p}agentStatus`, namedNode(`${NS.p}AgentStatus-paused`), changes);
    this.set(work, agent, `${NS.p}statusReason`, literal(reason), changes);
    await this.voidSignings(work, changes);
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work, this.shapesValidator());
    if (problems.length) {
      freeStore(work.store);
      console.error('The circuit breaker could not pause the agent:', problems);
      return;
    }
    const breaker: Principal = { person: `${NS.p}CircuitBreaker` };
    this.commitPlanned(breaker, agent, `${NS.p}PauseAgent`, work, changes, []);
    freeStore(work.store);
    const name = this.q(`SELECT ?n WHERE { <${agent}> rdfs:label ?n }`)[0]?.n ?? agent;
    const accountable = this.q(`SELECT ?p WHERE { <${agent}> p:accountablePerson ?p }`)[0]?.p;
    const recipients = this.q(`SELECT DISTINCT ?person WHERE { { <${agent}> p:accountablePerson ?person } UNION { ?person a p:Person } }`).map((r) => r.person)
      .filter((person) => person === accountable || this.effective({ person }).mayRunAnywhere(`${NS.p}ResumeAgent`).length);
    const at = this.now();
    const added: oxigraph.Quad[] = [];
    for (const person of recipients) {
      const n = namedNode(`${this.dataNamespace}notification/${++this.notificationCount}`);
      const add = (p: string, o: Term) => added.push(quad(n, namedNode(p), o, n));
      add(RDF_TYPE, namedNode(`${NS.p}Notification`));
      add(`${NS.p}recipient`, namedNode(person));
      add(`${NS.p}target`, namedNode(agent));
      add(`${NS.p}isWarning`, literal('true', namedNode(`${NS.xsd}boolean`)));
      add(`${NS.p}title`, literal(`${name} paused`));
      add(`${NS.p}message`, literal(`${reason}. It acts again only when a person resumes it.`));
      add(`${NS.p}clearedBy`, namedNode(`${NS.p}ResumeAgent`));
      add(`${NS.prov}generatedAtTime`, xsdDateTime(at));
    }
    this.options.journal?.append('notification', at, [], added);
    for (const q of added) this.graph.store.add(q);
  }

  /** The agent registered with a client at the identity provider, in its one role (spec 3.4, Outside agents, Authentication). */
  agentWithClient(client: string): Principal | undefined {
    const r = this.q(`SELECT ?agent WHERE { ?agent a p:Agent ; p:clientId ${JSON.stringify(client)} }`)[0];
    return r && { person: r.agent };
  }

  /** Refuses a principal who may not act now, such as an agent that is not active, with the reasons (spec 3.4). */
  admit(principal: Principal): Principal {
    this.authorize(principal);
    return principal;
  }

  /** True when the principal is an outside agent, not a person (spec 3.4, Outside agents). */
  private isAgent(principal: Principal | string): boolean {
    return ask(this.graph.store, `ASK { <${typeof principal === 'string' ? principal : principal.person}> a p:Agent }`);
  }

  private effectiveCache = new Map<string, { key: string; value: Effective }>();

  /**
   * The principal's effective permissions (spec 3.3, Many hats): the union of every role it holds, as the role or a
   * variant, each permission within its own holding's limits. Read again after every commit, since a change set may
   * change a role and a commit may change who holds what.
   */
  private effective(principal: Principal): Effective {
    // Holdings are dated (spec 3.3, Who changes access), so they are read again on a new day as after every commit.
    const key = `${this.commitCount} ${this.today()}`;
    const cached = this.effectiveCache.get(principal.person);
    if (cached?.key === key) return cached.value;
    const value = Effective.of(this.graph.store, principal.person, this.today());
    this.effectiveCache.set(principal.person, { key, value });
    return value;
  }

  /** Today, by the gateway's clock: the day holdings and assignments are read against. */
  private today(): string {
    return todayOf(this.now());
  }

  /** The canonical roles the principal holds, each once, in order. */
  private roles(principal: Principal): string[] {
    return this.effective(principal).roles();
  }

  /** A SPARQL VALUES clause binding the variable to each canonical role the principal holds. */
  private rolesValues(principal: Principal, variable = '?role'): string {
    return `VALUES ${variable} { ${this.roles(principal).map((r) => `<${r}>`).join(' ')} }`;
  }

  /** The principal's roles by name, joined as people read them: "Quality Lead and Drug Safety Physician". */
  private rolesLabel(principal: Principal): string {
    const names = this.roles(principal).map((r) => this.q(`SELECT ?l WHERE { <${r}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? r);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
  }

  /** Whether an object lies within the principal's scope, where every holding applies; outside it, only unscoped ones do. */
  private inScope(principal: Principal, object: string): boolean {
    return !this.scope(principal).outside.has(object);
  }

  /**
   * What does not exist for the principal (spec 3.3, Roles and permissions). For one object: its type, if no holding
   * that applies to it reaches it, and each property none of those holdings sees. For answers over many objects: the
   * types no holding reaches, and each property hidden either within the principal's scope or outside it, so nothing
   * one holding hides is shown through another that does not apply.
   */
  private hidden(principal: Principal, object?: string): Set<string> {
    const effective = this.effective(principal);
    if (object) return effective.hidden(this.inScope(principal, object), this.typeOf(object).type);
    const hidden = effective.hidden(true);
    if (effective.holdings.some((h) => !h.scoped) && effective.holdings.some((h) => h.scoped)) {
      const types = new Set(this.q(`SELECT ?t WHERE { ?t a p:ObjectType }`).map((r) => r.t));
      for (const x of effective.hidden(false)) if (!types.has(x)) hidden.add(x);
    }
    return hidden;
  }

  /**
   * The holdings whose permission to run a method on an object applies (spec 3.3, Many hats): the capacities the person
   * acts in, recorded with the commit. Empty when none applies.
   */
  private capacities(principal: Principal, method: string, object: string): string[] {
    const types = [this.typeOf(object).type, ...this.q(`SELECT ?t WHERE { <${object}> a ?t }`).map((r) => r.t)];
    const inScope = this.inScope(principal, object);
    const holdings = new Set<string>();
    for (const type of new Set(types)) for (const h of this.effective(principal).running(method, type, inScope)) holdings.add(h.iri);
    // Whoever drafted a change set may run what its drafter may, as whichever of their roles reads it (spec 3.3, Briefings).
    if (!holdings.size && this.drafterMay(principal, method, object)) for (const h of this.effective(principal).reaching(this.typeOf(object).type, inScope)) holdings.add(h.iri);
    return [...holdings];
  }

  /** Whether a method is also its object's drafter's to run, and the principal is the person who drafted it. */
  private drafterMay(principal: Principal, method: string, object: string): boolean {
    return !this.isAgent(principal) && ask(this.graph.store, `ASK { <${method}> p:alsoByDrafter true }`) && this.drafterOf(object) === principal.person;
  }

  /**
   * The capacities an act is recorded in (spec 3.3, Whose capacity, recorded): the holdings whose permission allowed it.
   * The platform's own principals, such as the circuit breaker, act as themselves; an agent holds one role. A create or
   * an edit is allowed by the holdings that may create or edit the type; a method by those that may run it on the object;
   * a read, or an act no permission names, by the holdings that reach the object's type.
   */
  private actedAs(principal: Principal, method: string, object: string, graph: Graph = this.graph): string[] {
    const effective = this.effective(principal);
    if (!effective.holdings.length) return [principal.person];
    if (this.isAgent(principal)) return effective.holdings.map((h) => h.iri);
    const type = select(graph.store, `SELECT ?t WHERE { <${object}> a ?t . ?t a p:ObjectType } LIMIT 1`)[0]?.t;
    if (!type) return effective.holdings.map((h) => h.iri);
    const inScope = this.inScope(principal, object);
    const allowed =
      method === `${NS.p}Create` ? effective.creating(type)
      : method === `${NS.p}Edit` ? effective.editing(type, inScope)
      : method === `${NS.p}ProposeOverview` ? this.owningHoldings(effective, object, graph)
      : effective.running(method, type, inScope);
    return (allowed.length ? allowed : effective.reaching(type, inScope)).map((h) => h.iri);
  }

  /** The holdings by which someone owns the type whose overview a change set changes. */
  private owningHoldings(effective: Effective, changeSet: string, graph: Graph) {
    const owners = new Set(this.operationsOf(changeSet, graph).flatMap((op) => (op.briefed ? briefingOwners(graph.store, op.briefed) : [])));
    return effective.holdings.filter((h) => owners.has(h.role));
  }

  /** A SHACL property path in the ontology, such as a scope path, as a SPARQL property path. */
  private pathSparql(node: string): string {
    const items: string[] = [];
    for (let list = node; list !== `${NS.rdf}nil` && ask(this.graph.store, `ASK { <${list}> rdf:first ?f }`); ) {
      const r = this.q(`SELECT ?first ?rest WHERE { <${list}> rdf:first ?first ; rdf:rest ?rest }`)[0];
      items.push(this.pathSparql(r.first));
      list = r.rest;
    }
    if (items.length) return `(${items.join('/')})`;
    const inverse = this.q(`SELECT ?x WHERE { <${node}> sh:inversePath ?x }`)[0]?.x;
    if (inverse) return `^(${this.pathSparql(inverse)})`;
    return `<${node}>`;
  }

  private scopeCache = new Map<string, { key: string; roots: Set<string>; outside: Set<string>; hidden: Set<string> }>();

  /**
   * Scope (spec 3.3): for a principal holding a scoped role, the roots of its assignments in force today, its own or its
   * organization's; the objects outside them, where only its unscoped holdings apply; and of those, the ones no unscoped
   * holding reaches, which do not exist for it. Nor does a signing request on an object the principal may not see.
   */
  private scope(principal: Principal): { roots: Set<string>; outside: Set<string>; hidden: Set<string> } {
    const effective = this.effective(principal);
    const today = this.today();
    const key = `${this.commitCount} ${today}`;
    const cached = this.scopeCache.get(principal.person);
    if (cached?.key === key) return cached;
    if (!effective.holdings.some((h) => h.scoped)) {
      const value = { key, roots: new Set<string>(), outside: new Set<string>(), hidden: new Set(this.unseenRequests(principal, new Set(), new Set())) };
      this.scopeCache.set(principal.person, value);
      return value;
    }
    const roots = new Set(this.q(`SELECT DISTINCT ?root WHERE { ?a a p:Assignment ; p:assignee ?who ; p:inScope ?root ; p:assignedFrom ?from .
        FILTER(?who = <${principal.person}> || EXISTS { <${principal.person}> (p:memberOf|p:operatedBy) ?who })
        FILTER(?from <= "${today}"^^xsd:date) OPTIONAL { ?a p:assignedUntil ?until } FILTER(!BOUND(?until) || ?until >= "${today}"^^xsd:date) }`).map((r) => r.root));
    const within = roots.size ? `FILTER(?root IN (${[...roots].map((r) => `<${r}>`).join(', ')}))` : 'FILTER(false)';
    const outside = new Set<string>();
    const hidden = new Set<string>();
    const out = (o: string, type: string) => {
      outside.add(o);
      if (!effective.reaches(type, false)) hidden.add(o);
    };
    for (const { type } of this.q(`SELECT ?type WHERE { ?type a p:ObjectType ; p:scopeRoot true }`)) {
      for (const { o } of this.q(`SELECT ?o WHERE { ?o a <${type}> }`)) if (!roots.has(o)) out(o, type);
    }
    for (const { type, path } of this.q(`SELECT ?type ?path WHERE { ?type a p:ObjectType ; p:scopePath ?path }`)) {
      for (const { o } of this.q(`SELECT ?o WHERE { ?o a <${type}> FILTER NOT EXISTS { ?o ${this.pathSparql(path)} ?root ${within} } }`)) out(o, type);
    }
    for (const r of this.unseenRequests(principal, outside, hidden)) hidden.add(r);
    const value = { key, roots, outside, hidden };
    this.scopeCache.set(principal.person, value);
    return value;
  }

  /** The signing requests on objects the principal may not see (spec 3.3, The notary practice, Who sees it). */
  private unseenRequests(principal: Principal, outside: Set<string>, hidden: Set<string>): string[] {
    const effective = this.effective(principal);
    return this.q(`SELECT ?r ?target ?type WHERE { ?r a p:SigningRequest ; p:signingTarget ?target . ?target a ?type . ?type a p:ObjectType }`)
      .filter((x) => hidden.has(x.target) || !effective.reaches(x.type, !outside.has(x.target)))
      .map((x) => x.r);
  }

  /** Whether the object exists for the principal: inside its scope, when it is scoped (spec 3.3, Out of scope is invisible). */
  private visible(principal: Principal, object: string): boolean {
    return !this.scope(principal).hidden.has(object);
  }

  /** A SPARQL filter that leaves out the objects outside the principal's scope, bound to the variable given. */
  private scopeFilter(principal: Principal, variable: string): string {
    const { hidden } = this.scope(principal);
    return hidden.size ? `FILTER(${variable} NOT IN (${[...hidden].map((o) => `<${o}>`).join(', ')}))` : '';
  }

  /** An object the principal may know exists: in its scope, and, for an agent, of a type it reads. Otherwise not found. */
  private resolveFor(principal: Principal, idOrIri: string): string {
    const object = this.resolve(idOrIri);
    if (!this.visible(principal, object)) throw new GatewayError(404, [`No object ${idOrIri}`]);
    if (this.isAgent(principal) && !this.canRead(principal, this.typeOf(object).type)) throw new GatewayError(404, [`No object ${idOrIri}`]);
    return object;
  }

  // ---------------------------------------------------------------- describe

  describe(principal: Principal): TypeDescription[] {
    this.authorize(principal);
    const hidden = this.hidden(principal);
    const types = (this.q(`SELECT ?type ?label ?comment ?domain WHERE {
        ?type a p:ObjectType ; rdfs:label ?label ; rdfs:comment ?comment ; p:inDomain/rdfs:label ?domain } ORDER BY ?label`) as { type: string; label: string; comment: string; domain: string }[])
      .filter((t) => !hidden.has(t.type));
    return types.map((t) => ({
      ...t,
      dimensions: this.q(`SELECT ?dimension ?label ?scheme WHERE { ?dimension p:dimensionOf <${t.type}> ; rdfs:label ?label ; p:valuesFrom ?scheme }`).map(
        (d) => ({ ...d, values: this.q(`SELECT ?value ?label WHERE { ?value skos:inScheme <${d.scheme}> ; skos:prefLabel ?label }`) }),
      ),
      methods: this.q(`SELECT ?method ?label ?comment WHERE { ?method p:appliesTo <${t.type}> ; rdfs:label ?label ; rdfs:comment ?comment } ORDER BY ?label`).map(
        (m) => ({ ...m, archetype: archetypeOf(this.graph.store, m.method), steps: stepsOf(this.graph.store, m.method), inputs: this.inputs(m.method) }),
      ),
      relationships: this.ends(t.type).filter((e) => !hidden.has(e.type)),
    }));
  }

  private endsCache = new Map<string, RelationshipEndDescription[]>();
  /** The shapes, compiled once for validating commits, until the structure changes (spec 3.7). */
  private compiledShapes?: ReturnType<typeof validatorFor>;

  private shapesValidator() {
    this.compiledShapes ??= validatorFor(this.graph);
    return this.compiledShapes;
  }

  /**
   * A working copy of the current state (spec 3.4, commit step 4): the default graph only, copied inside the store's own
   * engine, as N-Triples, so no statement becomes a JavaScript object on the way.
   */
  private workingCopy(): oxigraph.Store {
    const copy = new oxigraph.Store();
    copy.load(this.graph.store.dump({ format: 'application/n-triples', from_graph_name: defaultGraph() }), { format: 'application/n-triples' });
    return copy;
  }

  /**
   * The changes a person reads in a preview or an outcome. A change to the structure shows only what happens to objects,
   * such as the change set's status and the objects that move: what happens to the structure is its impact (spec 3.7).
   */
  private shownChanges(method: string, changes: Change[], work: Graph): Change[] {
    if (!this.changesStructure(method)) return changes;
    return changes.filter((c) => c.property !== `${NS.p}patch` && ask(work.store, `ASK { <${c.subject}> p:identifier ?i ; a ?t . ?t a p:ObjectType FILTER NOT EXISTS { ?t p:inDomain p:Structure FILTER(?t NOT IN (p:ChangeSet)) } }`));
  }

  /** Whether a method changes the structure itself (spec 3.7). */
  private changesStructure(method: string): boolean {
    return ask(this.graph.store, `ASK { <${method}> p:effect/a ?k FILTER(?k IN (p:ApplyStructureChange, p:RollBackStructureChange)) }`);
  }

  /**
   * A type's relationship ends, from its shapes and the shapes that point at it (spec 3.1): each relationship read from
   * this side, with its containment and whether it holds at most one object. The ontology does not change while the
   * gateway runs, so the answer is kept.
   */
  private ends(type: string): RelationshipEndDescription[] {
    const cached = this.endsCache.get(type);
    if (cached) return cached;
    const ends = relationshipEnds(this.graph.store, type);
    this.endsCache.set(type, ends);
    return ends;
  }

  /** Highest urgency of the object's state values; 0 when none is urgent (spec 5.1). */
  private urgencyOf(object: string): number {
    return Number(this.q(`SELECT (MAX(?u) AS ?max) WHERE { <${object}> ?d ?v . ?d a p:StateDimension . ?v p:urgency ?u }`)[0]?.max ?? 0);
  }

  /** The object's earliest deadline that holds in its present state, as an ISO date (spec 5.1). */
  private deadlineOf(object: string): string | undefined {
    return this.q(`SELECT (MIN(?date) AS ?first) WHERE { VALUES ?o { <${object}> } ?o ?p ?date . ${DEADLINE_HOLDS} }`)[0]?.first;
  }

  private typeLabels(type: string): { typeLabel: string; pluralLabel: string } {
    return typeLabels(this.graph.store, type);
  }

  private inputs(method: string) {
    return this.q(`SELECT ?input ?name ?label ?datatype ?valuesFrom ?objectOf ?isActor ?choicesAlong ?perObject ?manyValues ?permissionsAlong ?permissionsForMatch ?takesFile ?startEmpty ?defaultValue ?judgment ?reason WHERE {
        <${method}> p:input ?input . ?input p:inputName ?name ; rdfs:label ?label ; p:order ?order .
        OPTIONAL { ?input p:datatype ?datatype } OPTIONAL { ?input p:valuesFrom ?valuesFrom } OPTIONAL { ?input p:manyValues ?manyValues }
        OPTIONAL { ?input p:objectOf ?objectOf } OPTIONAL { ?input p:isActor ?isActor } OPTIONAL { ?input p:choicesAlong ?choicesAlong } OPTIONAL { ?input p:perObject ?perObject }
        OPTIONAL { ?input p:permissionsAlong ?permissionsAlong } OPTIONAL { ?input p:permissionsForMatch ?permissionsForMatch }
        OPTIONAL { ?input p:takesFile ?takesFile } OPTIONAL { ?input p:permissionsStartEmpty ?startEmpty } OPTIONAL { ?input p:defaultValue ?defaultValue }
        OPTIONAL { ?input p:personsJudgment ?judgment } OPTIONAL { ?input p:isReason ?reason } } ORDER BY ?order`);
  }

  /** The role or variant an input of permissions is offered against: the one reached from the object along its path. */
  private permissionsHeld(object: string, along: string, graph?: Graph): string {
    const held = this.q(`SELECT ?h WHERE { <${object}> <${along}> ?h }`, graph)[0]?.h;
    if (!held) throw new GatewayError(400, ['This object holds no role whose permissions can be changed']);
    return held;
  }

  // ---------------------------------------------------------------- people (development)

  /**
   * The people and agents in the graph, with the roles each may act in. For the development persona
   * switcher only (design system spec 4.1); the HTTP transport serves it in development mode only.
   */
  /**
   * The person a signed-in account acts as (spec 3.4, Identity): the person in the graph with that email, and their roles.
   * Undefined when nobody has it.
   */
  personWithEmail(email: string): Person | undefined {
    const found = this.q(`SELECT ?person WHERE { ?person a p:Person ; p:email ?email FILTER(LCASE(STR(?email)) = ${JSON.stringify(email.toLowerCase())}) }`)[0];
    return found && this.people().find((p) => p.person === found.person);
  }

  /**
   * Everyone in the graph with what they hold today (spec 3.3, Many hats; Who changes access): each holding is a role, or
   * a variant of one, which names its role; each with the work domain its role is mainly in, which groups people where
   * they are chosen among. Someone who holds nothing today is listed with no roles, so a role can be granted to them.
   */
  people(): Person[] {
    const today = this.today();
    return this.q(`SELECT ?person ?name WHERE { ?person a p:Person ; rdfs:label ?name } ORDER BY ?name`).map(({ person, name }) => {
      const held = heldOn(this.graph.store, person, today).map((h) => {
        const r = this.q(`SELECT ?label ?variantOf ?variantOfLabel ?domain ?domainLabel WHERE { <${h}> rdfs:label ?label .
            OPTIONAL { <${h}> p:variantOf ?variantOf . ?variantOf rdfs:label ?variantOfLabel }
            BIND(COALESCE(?variantOf, <${h}>) AS ?role)
            OPTIONAL { ?role p:mainlyIn ?domain . ?domain rdfs:label ?domainLabel } } LIMIT 1`)[0];
        return {
          role: h,
          label: r.label,
          ...(r.variantOf ? { variantOf: r.variantOf, variantOfLabel: r.variantOfLabel } : {}),
          ...(r.domain ? { domain: r.domain, domainLabel: r.domainLabel } : {}),
        };
      });
      return { person, name, roles: held.sort((a, b) => a.label.localeCompare(b.label)) };
    });
  }

  // ---------------------------------------------------------------- navigation and to do

  /**
   * The object world of the principal's work: the entry types of their roles' work domains, limited to what they may
   * read (spec 5.1). A type whose objects are part of another object is reached inside it, unless the role works across it;
   * a type a role works across from another domain is listed in the role's domain too.
   */
  navigation(principal: Principal): NavigationDomain[] {
    this.authorize(principal);
    const hidden = this.hidden(principal);
    const contained = new Set(this.q(`SELECT DISTINCT ?type WHERE {
        { ?shape (sh:targetClass|p:describes) ?type ; sh:property ?ps . ?ps sh:path ?rel . ?rel p:partOf true }
        UNION { ?ps sh:path ?rel . ?rel p:hasPart true . ?ps (sh:class|sh:or/rdf:rest*/rdf:first/sh:class) ?type }
      }`).map((r) => r.type));
    for (const { type } of this.q(`SELECT ?type WHERE { ${this.rolesValues(principal)} ?role p:worksAcross ?type }`)) contained.delete(type);
    // The domains every role the person holds works in, once each (spec 3.3, Many hats).
    const domains = this.q(`SELECT DISTINCT ?domain ?label WHERE { ${this.rolesValues(principal)} ?role p:worksIn ?domain . ?domain rdfs:label ?label } ORDER BY ?label`);
    return domains.map(({ domain, label }) => ({
      domain,
      label,
      types: this.q(`SELECT ?type ?label ?pluralLabel (COUNT(?o) AS ?count) WHERE {
          ?type a p:ObjectType ; rdfs:label ?label ; p:pluralLabel ?pluralLabel .
          # Its own types, and those its roles there work across from another domain (spec 3.1, Domains described apart, and joined).
          { ?type p:inDomain <${domain}> } UNION {
            ${this.rolesValues(principal)} ?role p:worksIn <${domain}> ; p:worksAcross ?type .
            # Once only: not when the person works in the type's own domain too.
            FILTER NOT EXISTS { ${this.rolesValues(principal, '?other')} ?other p:worksIn ?own . ?type p:inDomain ?own } }
          OPTIONAL { ?o a ?type ${this.scopeFilter(principal, '?o')} } } GROUP BY ?type ?label ?pluralLabel ORDER BY ?label`)
        .filter((t) => !hidden.has(t.type) && !contained.has(t.type))
        .map((t) => ({ type: t.type, label: t.label, pluralLabel: t.pluralLabel, count: Number(t.count), ...(this.mayCreate(principal, t.type) ? { creatable: true } : {}) })),
    })).filter((d) => d.types.length > 0);
  }

  /**
   * To do (spec 5.1): objects where the principal can run a task now, or urgent objects where they can run
   * any method. Ordered by nearest deadline, then urgency.
   */
  async todo(principal: Principal): Promise<ToDoItem[]> {
    this.authorize(principal);
    const effective = this.effective(principal);
    // Methods some holding may run on a type it reaches; whether one applies to each object is checked per object below.
    const methods = this.q(`SELECT DISTINCT ?method ?label ?type ?onDemand ?mainAction WHERE {
        ?method a p:Method ; p:appliesTo ?type ; rdfs:label ?label .
        FILTER NOT EXISTS { ?method p:onSet true }
        OPTIONAL { ?method p:onDemand ?onDemand } OPTIONAL { ?method p:mainAction ?mainAction } } ORDER BY ?label`).filter((m) => effective.running(m.method, m.type).length);
    const preconditions = new Map<string, string[]>();
    for (const { method } of methods) preconditions.set(method, this.q(`SELECT ?pre WHERE { <${method}> p:precondition ?pre }`).map((r) => r.pre));
    const validator = validatorFor(this.graph);

    const items: ToDoItem[] = [];
    for (const type of new Set(methods.map((m) => m.type))) {
      for (const { o } of this.q(`SELECT ?o WHERE { ?o a <${type}> ${this.scopeFilter(principal, '?o')} }`)) {
        const urgency = this.urgencyOf(o);
        const tasks: ToDoItem['tasks'] = [];
        const actions: ToDoItem['actions'] = [];
        for (const m of methods.filter((m) => m.type === type)) {
          const isTask = m.onDemand !== 'true';
          if (!isTask && urgency < 3) continue;
          if (!this.mayRunNow(principal, o, m.method)) continue;
          if ((await conformanceProblems(this.graph, o, preconditions.get(m.method)!, validator)).length) continue;
          const option = { method: m.method, label: m.label, archetype: archetypeOf(this.graph.store, m.method) };
          if (isTask) tasks.push({ ...option, ...(m.mainAction === 'true' ? { mainAction: true } : {}) });
          else actions.push({ ...option, onDemand: true });
        }
        if (!tasks.length && !(urgency >= 3 && actions.length)) continue;
        const deadline = this.deadlineOf(o);
        items.push({ object: this.summary(o), tasks, actions, urgency, ...(deadline ? { deadline } : {}) });
      }
    }
    items.sort(
      (a, b) =>
        (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
        b.urgency - a.urgency ||
        a.object.identifier.localeCompare(b.object.identifier, undefined, { numeric: true }),
    );
    this.recordAgentReads(principal, items.map((i) => i.object.iri));
    return items;
  }

  /** Whether a method is the principal's to run on an object, whatever the object's state: permitted, workable, and by no rule kept from them. */
  private mayRunNow(principal: Principal, object: string, method: string): boolean {
    return this.capacities(principal, method, object).length > 0 && !this.unavailable(method).length && !this.ownerBlocks(principal, object, method).length;
  }

  // ---------------------------------------------------------------- briefings (spec 3.3, Briefings)

  /**
   * How the principal is briefed on an object: its overview's figures, tier by tier, from the briefing for each of their
   * roles. Undefined when the object's type has none, so its details stand alone. Every object of a type that holds
   * personal data that a figure counts is read, and recorded as one read.
   */
  async brief(principal: Principal, idOrIri: string): Promise<BriefingView | undefined> {
    const { briefing, inForce, object } = this.briefingOf(principal, idOrIri);
    if (!briefing) return undefined;
    const { view, counted } = await briefing.view();
    this.recordCounted(principal, object, counted);
    if (!this.isAgent(principal)) this.use.read(principal.person, object, this.typeOf(object).type, this.today(), inForce, view);
    const label = (iri: string) => this.labelIn(iri);
    // Why a briefing could not be used is told to whoever can put it right, never to anyone else.
    const mayChange = this.mayWriteOverview(principal, this.typeOf(object).type);
    const refused = inForce.flatMap((b) => (b.refused && this.roles(principal).includes(b.refused.owner ?? '') ? [{ label: b.refused.label, problems: b.refused.problems }] : []));
    const briefed: BriefingView = {
      briefings: inForce.map((b) => ({ label: b.label, version: b.number, reference: b.reference, adapts: b.adapts, ...(b.role ? { role: label(b.role) } : {}) })),
      ...view,
      ...(this.effective(principal).holdings.some((h) => h.scoped) ? { scoped: true } : {}),
      ...(refused.length ? { refused } : {}),
      ...(mayChange ? { mayChange: true as const } : {}),
    };
    const facts = this.options.verdictModel && !this.isAgent(principal) ? this.factsFor(principal, object, briefed, inForce) : undefined;
    this.briefed.delete(`${principal.person} ${object}`);
    if (!facts) return briefed;
    // Wording it is no second read: the model is given what this overview read, while nothing has been committed since.
    this.briefed.set(`${principal.person} ${object}`, { at: this.asRead(), verdict: briefed.verdict, facts });
    forgetOldest(this.briefed, Gateway.VERDICTS_KEPT);
    const kept = this.worded.get(JSON.stringify(facts));
    return { ...briefed, verdict: kept?.settled ? { ...briefed.verdict, ...kept.settled } : { ...briefed.verdict, mayBeWorded: true } };
  }

  /** What people do with their overviews, until enough of them have for it to be written (spec 3.3, Improved from use). */
  private readonly use = new BriefingUse((of, totals) => this.recordUse(of, totals));

  /** Writes totals that name nobody. A count that cannot be written waits, and never stops someone reading. */
  private recordUse(of: UseOf, totals: UseTotals): boolean {
    const g = namedNode(`${this.dataNamespace}use`);
    const last = Math.max(0, ...this.q(`SELECT ?u WHERE { GRAPH <${g.value}> { ?u a p:BriefingUse } }`).map((r) => Number(r.u.split('-').pop())));
    const use = `${g.value}/use-${last + 1}`;
    const say = (subject: string, property: string, value: Term) => quad(namedNode(subject), namedNode(property.includes('://') ? property : `${NS.p}${property}`), value, g);
    const a = (subject: string, type: string) => say(subject, RDF_TYPE, namedNode(`${NS.p}${type}`));
    const whole = (n: number) => literal(String(n), namedNode(`${NS.xsd}integer`));
    const quads = [
      a(use, 'BriefingUse'), say(use, 'useOfVersion', namedNode(of.version)), say(use, 'useOnType', namedNode(of.type)), say(use, 'useByRole', namedNode(of.role)),
      say(use, 'visits', whole(totals.visits)), say(use, 'visitsAsking', whole(totals.asked)),
      ...totals.figures.flatMap((f, i) => {
        const at = `${use}/figure-${i + 1}`;
        return [say(use, 'figureUse', namedNode(at)), a(at, 'FigureUse'), say(at, 'figureKey', literal(f.key)), say(at, `${NS.rdfs}label`, literal(f.label)), say(at, 'visits', whole(f.shown)), say(at, 'visitsOpening', whole(f.opened))];
      }),
      ...totals.about.flatMap((t, i) => {
        const at = `${use}/type-${i + 1}`;
        return [say(use, 'askedAbout', namedNode(at)), a(at, 'TypeAskedAbout'), say(at, 'typeAsked', namedNode(t.type)), say(at, 'visits', whole(t.visits))];
      }),
    ];
    try {
      this.options.journal?.append('use', this.now(), [], quads);
    } catch (error) {
      console.warn('How overviews are used could not be written.', error instanceof Error ? error.message : error);
      return false;
    }
    for (const q of quads) this.graph.store.add(q);
    return true;
  }

  /** Everything written of a version's use, to go with the version when it is rolled back. */
  private useQuads(version: string): oxigraph.Quad[] {
    const g = namedNode(`${this.dataNamespace}use`);
    const uses = this.q(`SELECT ?u WHERE { GRAPH <${g.value}> { ?u p:useOfVersion <${version}> } }`).map((r) => r.u);
    const parts = uses.flatMap((u) => this.q(`SELECT ?x WHERE { GRAPH <${g.value}> { <${u}> p:figureUse|p:askedAbout ?x } }`).map((r) => r.x));
    return [...uses, ...parts].flatMap((s) => this.graph.store.match(namedNode(s), null, null, g) as oxigraph.Quad[]);
  }

  /** How a role has used a version of a briefing on a type, over everything written; undefined when nothing is. */
  private useOf(principal: Principal, of: UseOf): OverviewUse | undefined {
    const g = `${this.dataNamespace}use`;
    const uses = `?u p:useOfVersion <${of.version}> ; p:useOnType <${of.type}> ; p:useByRole <${of.role}>`;
    const [all] = this.q(`SELECT (SUM(?v) AS ?visits) (SUM(?a) AS ?asked) WHERE { GRAPH <${g}> { ${uses} ; p:visits ?v ; p:visitsAsking ?a } }`);
    if (!Number(all?.visits ?? 0)) return undefined;
    return {
      visits: Number(all.visits),
      asked: Number(all.asked),
      figures: this.q(`SELECT ?key (SAMPLE(?l) AS ?label) (SUM(?v) AS ?shown) (SUM(?o) AS ?opened) WHERE { GRAPH <${g}> { ${uses} ; p:figureUse ?f . ?f p:figureKey ?key ; rdfs:label ?l ; p:visits ?v ; p:visitsOpening ?o } } GROUP BY ?key ORDER BY DESC(?opened) ?label`)
        .map((f) => ({ key: f.key, label: f.label, shown: Number(f.shown), opened: Number(f.opened) })),
      about: this.q(`SELECT ?type (SUM(?v) AS ?n) WHERE { GRAPH <${g}> { ${uses} ; p:askedAbout ?t . ?t p:typeAsked ?type ; p:visits ?v } } GROUP BY ?type ORDER BY DESC(?n) ?type`)
        .filter((t) => this.canRead(principal, t.type))
        .map((t) => ({ type: t.type, pluralLabel: this.typeLabels(t.type).pluralLabel, visits: Number(t.n) })),
    };
  }

  /** The last overviews read, and what a model would be given to word their verdicts, by person and object. */
  private briefed = new Map<string, { at: string; verdict: BriefingView['verdict']; facts: VerdictFacts }>();
  /** Verdicts worded by a model, by exactly what it was given, so the same figures read the same. */
  private worded = new Map<string, { words: Promise<Partial<BriefingView['verdict']>>; settled?: Partial<BriefingView['verdict']> }>();
  private static readonly VERDICTS_KEPT = 500;
  /** What a read holds for: until the next commit, or the next day. */
  private asRead = () => `${this.commitCount} ${this.today()}`;

  /**
   * An overview's verdict, its sentence worded by the connected model where that passes the gateway's checks (spec 3.3,
   * Briefings, The verdict, worded by a model). The rules' otherwise, with why when a model was asked. Undefined when the
   * object's type has no briefing.
   */
  async verdict(principal: Principal, idOrIri: string): Promise<BriefingView['verdict'] | undefined> {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    if (!this.canRead(principal, this.typeOf(object).type)) throw new GatewayError(403, ['Your role cannot read this object']);
    const key = `${principal.person} ${object}`;
    if (this.briefed.get(key)?.at !== this.asRead()) {
      const view = await this.brief(principal, object);
      if (!view?.verdict.mayBeWorded) return view?.verdict;
    }
    const { verdict, facts } = this.briefed.get(key)!;
    const given = JSON.stringify(facts);
    let entry = this.worded.get(given);
    if (!entry) {
      const asked: { words: Promise<Partial<BriefingView['verdict']>>; settled?: Partial<BriefingView['verdict']> } = { words: this.wordVerdict(facts) };
      entry = asked;
      this.worded.set(given, asked);
      forgetOldest(this.worded, Gateway.VERDICTS_KEPT);
      // A model that failed is asked again next time; one that answered is not.
      asked.words.then((words) => (asked.settled = words), () => this.worded.delete(given));
    }
    try {
      return { ...verdict, ...(await entry.words) };
    } catch (error) {
      return { ...verdict, reason: withCause('The model could not word the verdict, so it is the rules’.', error) };
    }
  }

  /** The model's sentence once it passes, asked for at most twice, or why the rules' stands. Rejects when the model fails. */
  private async wordVerdict(facts: VerdictFacts): Promise<Partial<BriefingView['verdict']>> {
    const named = (words: string[]) => (words.length ? this.q(`SELECT DISTINCT ?id WHERE { VALUES ?id { ${words.map((w) => JSON.stringify(w)).join(' ')} } ?o p:identifier ?id }`).map((r) => r.id) : []);
    let refused: { sentence: string; problems: string[] } | undefined;
    for (let asked = 0; asked < 2; asked++) {
      const worded: WordedVerdict = await this.options.verdictModel!.word({ facts, maxLength: VERDICT_LENGTH, ...(refused ? { refused } : {}) });
      const sentence = worded.sentence.trim();
      const problems = verdictProblems(sentence, facts, named);
      if (!problems.length) return { sentence, model: worded.model };
      refused = { sentence, problems };
    }
    return { reason: 'The model’s sentence did not pass the platform’s checks, so the verdict is the rules’.' };
  }

  /** What a model is given to word a verdict: figures, names from the ontology and identifiers, never a record. */
  private factsFor(principal: Principal, object: string, view: BriefingView, inForce: BriefingInForce[]): VerdictFacts | undefined {
    const objectOf = (iri: string): VerdictObject => {
      const { identifier, typeLabel, type, state } = this.summary(iri);
      const hidden = this.hidden(principal, iri);
      const unseen = new Set(this.q(`SELECT ?d ?label WHERE { ?d p:dimensionOf <${type}> ; rdfs:label ?label }`).filter((r) => hidden.has(r.d)).map((r) => r.label));
      return { identifier, type: typeLabel, state: Object.fromEntries(Object.entries(state).filter(([dimension]) => !unseen.has(dimension))) };
    };
    const description = this.q(`SELECT ?c WHERE { <${this.typeOf(object).type}> rdfs:comment ?c } LIMIT 1`)[0]?.c;
    const guidance = inForce.flatMap((b) => this.q(`SELECT ?g WHERE { <${b.version}> p:guidance ?g } LIMIT 1`).map((r) => r.g));
    return verdictFacts(view, { ...objectOf(object), ...(description ? { typeDescription: description } : {}) }, this.roles(principal).map((r) => this.labelIn(r)), [...new Set(guidance)], objectOf);
  }

  /** Exactly the objects a figure of an object's briefing counts, or one of its parts (spec 3.3, Briefings, Its floor). */
  async briefingObjects(principal: Principal, idOrIri: string, key: string, part?: string): Promise<{ label: string; comment: string; objects: ObjectSummary[] }> {
    const { briefing, object } = this.briefingOf(principal, idOrIri);
    const found = await briefing?.behind(key, part);
    if (!found) throw new GatewayError(404, ['No such figure']);
    this.recordCounted(principal, object, found.objects);
    if (!this.isAgent(principal)) this.use.opened(principal.person, object, key, this.today());
    return { ...found, objects: found.objects.map((o) => this.summary(o)) };
  }

  /** The briefings the principal is given on an object, ready to answer. */
  private briefingOf(principal: Principal, idOrIri: string): { briefing?: Briefing; inForce: BriefingInForce[]; object: string } {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!this.canRead(principal, type)) throw new GatewayError(403, ['Your role cannot read this object']);
    // The role whose work domain holds the type comes first (spec 3.3, A person with several roles).
    const near = new Set(this.q(`SELECT ?role WHERE { ${this.rolesValues(principal)} ?role p:worksIn ?domain . <${type}> p:inDomain ?domain }`).map((r) => r.role));
    const roles = [...this.roles(principal)].sort((a, b) => Number(near.has(b)) - Number(near.has(a)));
    const ends = (t: string) => this.ends(t);
    const inForce = briefingsFor(this.graph.store, ends, type, roles, this.today());
    if (!inForce.length) return { inForce, object };
    return { briefing: new Briefing(this.briefingSource(principal, roles), object, type, inForce), inForce, object };
  }

  /** What a briefing is told of the person and the graph: every figure is what they themselves may read, whichever roles it is for. */
  private briefingSource(principal: Principal, roles: string[]): BriefingSource {
    const hidden = this.hidden(principal);
    return {
      store: this.graph.store,
      today: this.today(),
      roles,
      ends: (t) => this.ends(t),
      reaches: (t) => this.canRead(principal, t),
      hides: (p) => hidden.has(p),
      visible: (o) => this.visible(principal, o),
      summary: (o) => this.summary(o),
      labelOf: (iri) => this.labelIn(iri),
      metricMatches: (metric, t) => this.metricMatches(principal, metric, t, this.today()),
      matching: (t, states, pastDue) => this.matching(principal, t, states, pastDue, this.today()),
      healthOf: (count, watch, risk, more) => this.healthOf(count, watch, risk, more),
      tasksOn: (objects) => this.tasksOn(principal, objects),
      worksOn: (t) => this.worksOn(principal, t),
      numbersOf: (objects, t) => {
        const list = objects.map((iri) => ({ iri, type: t }));
        return list.length ? this.numbersOf(this.hiddenIn(principal, list), list) : [];
      },
    };
  }

  /** How much the principal's roles work on a type (spec 3.3, From the description): 2 for running a task on it, 1 for any other method, creating or editing, 0 for reading. */
  private worksOn(principal: Principal, type: string): 0 | 1 | 2 {
    const holds = this.effective(principal);
    const runs = (methods: Record<string, string>[]) => methods.some((m) => holds.running(m.method, type).length);
    if (runs(this.taskMethods(type))) return 2;
    return holds.creating(type).length || holds.editing(type).length || runs(this.q(`SELECT DISTINCT ?method WHERE { ?method a p:Method ; p:appliesTo <${type}> }`)) ? 1 : 0;
  }

  // ---------------------------------------------------------------- changing an overview (spec 3.3, Briefings)

  /** Whether a person may write how roles are briefed on a type: they hold a role that owns it. An agent never does. */
  private mayWriteOverview(principal: Principal, type: string): boolean {
    return !this.isAgent(principal) && this.canRead(principal, type) && briefingOwners(this.graph.store, type).some((o) => this.roles(principal).includes(o));
  }

  /** The object's type, for an owner of it who may read the object. */
  private overviewOf(principal: Principal, idOrIri: string): { object: string; type: string } {
    this.authorize(principal);
    if (this.isAgent(principal)) throw new GatewayError(403, ['Only a person changes how people are briefed']);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!this.canRead(principal, type)) throw new GatewayError(403, ['Your role cannot read this object']);
    if (!this.mayWriteOverview(principal, type)) throw new GatewayError(403, [`Only an owner of ${this.typeLabels(type).pluralLabel.toLowerCase()} may change their overview: ${briefingOwners(this.graph.store, type).map((o) => this.labelIn(o)).join(' or ')}`]);
    return { object, type };
  }

  /** The roles that can be briefed on a type: those that read it, but for the roles agents hold. */
  private briefedRoles(type: string): BriefedRole[] {
    return this.q(`SELECT ?r ?l WHERE { ?r a p:Role ; rdfs:label ?l FILTER NOT EXISTS { ?r p:forAgents true } } ORDER BY ?l`)
      .filter((r) => readableBy(this.graph.store, r.r).reaches(type))
      .map((r) => {
        const b = this.givenNow(type, r.r);
        return { role: r.r, label: r.l, ...(b ? { briefing: { label: b.label, version: b.number, reference: b.reference } } : {}) };
      });
  }

  private givenNow(type: string, role: string): BriefingInForce | undefined {
    return briefingsFor(this.graph.store, (t) => this.ends(t), type, [role], this.today())[0];
  }

  /** What of the ontology a draft may be made from: what the role may read and the person too, with how many objects each path reaches for them. */
  private overviewMaterial(principal: Principal, type: string, role: string, inUse: DraftQuestion[]): BriefingMaterial {
    const theirs = readableBy(this.graph.store, role);
    const hidden = this.hidden(principal);
    const reader: MaterialReader = {
      reaches: (t) => theirs.reaches(t) && this.canRead(principal, t),
      hides: (x) => theirs.hides(x) || hidden.has(x),
      count: (path, t) => Number(this.q(`SELECT (COUNT(DISTINCT ?o) AS ?n) WHERE { ?from a <${type}> . ?from ${path} ?o . ?o a <${t}> ${this.scopeFilter(principal, '?from')} ${this.scopeFilter(principal, '?o')} }`)[0]?.n ?? 0),
    };
    const ends = (t: string) => this.ends(t);
    return withQuestions(this.graph.store, materialFor(this.graph.store, ends, type, role, reader), inUse, reader);
  }

  /** What an owner needs to change how a role is briefed on objects of this one's type (spec 3.3, Briefings, Asking for one). */
  overviewAuthoring(principal: Principal, idOrIri: string, role?: string): OverviewAuthoring {
    const { type } = this.overviewOf(principal, idOrIri);
    const roles = this.briefedRoles(type);
    const chosen = role ?? roles.find((r) => this.roles(principal).includes(r.role))?.role ?? roles[0]?.role;
    if (!chosen || !roles.some((r) => r.role === chosen)) throw new GatewayError(400, ['Choose a role that reads these objects']);
    const now = this.givenNow(type, chosen);
    const inUse = now && !now.reference ? now.questions.map(asDraftQuestion) : [];
    const material = this.overviewMaterial(principal, type, chosen, inUse);
    const after = briefingOf(this.graph.store, type, chosen)?.versions.at(-1)?.version;
    const guidance = now ? (this.q(`SELECT ?g WHERE { <${now.version}> p:guidance ?g } LIMIT 1`)[0]?.g ?? '') : '';
    const use = now && this.useOf(principal, { type, role: chosen, version: now.version });
    return {
      type,
      ...this.typeLabels(type),
      roles,
      start: { type, role: chosen, ...(after ? { after } : {}), guidance, questions: now?.reference === false ? inUse : startingQuestions(this.graph.store, (t) => this.ends(t), material) },
      startedFrom: now ? { label: now.label, version: now.number, reference: now.reference } : { label: 'nothing', version: '', reference: true },
      material,
      drafts: Boolean(this.options.briefingModel),
      sending: this.overviewSending(principal, type),
      ...(use ? { use } : {}),
    };
  }

  /** Who may decide on a change to a type's overview and who may put it in use, and why the person could not send one (spec 3.3, Who approves it). */
  private overviewSending(principal: Principal, type: string): OverviewAuthoring['sending'] {
    const changeSet = `${NS.p}ChangeSet`;
    const owners = briefingOwners(this.graph.store, type);
    const people = this.q(`SELECT ?person ?name WHERE { ?person a p:Person ; rdfs:label ?name } ORDER BY ?name`).map((r) => ({ person: r.person, name: r.name }));
    const able = (method: string) => people.filter((p) => this.effective(p).running(`${NS.p}${method}`, changeSet).length);
    const approvers = able('ApproveChangeSet').filter((p) => p.person !== principal.person && owners.some((o) => this.roles(p).includes(o))).map((p) => p.name);
    const appliers = able('ApplyChangeSet').map((p) => p.name);
    const things = this.typeLabels(type).pluralLabel.toLowerCase();
    return {
      approvers,
      appliers,
      blocked: [
        ...(this.canRead(principal, changeSet) && this.canRead(principal, `${NS.p}Operation`) ? [] : ['Your role does not read change sets, so you could not follow what becomes of it.']),
        ...(approvers.length ? [] : [`Nobody else who owns ${things} may approve a change to the structure.`]),
        ...(appliers.length ? [] : ['Nobody may apply a change to the structure here.']),
      ],
    };
  }

  /** Statements written to a working copy, each recorded as a change. */
  private writing(work: Graph, changes: Change[]): Write {
    const whole = namedNode(`${NS.xsd}integer`);
    return (subject, property, value) =>
      this.addStatement(work, subject, property, 'iri' in value ? namedNode(value.iri) : 'text' in value ? literal(value.text) : 'whole' in value ? literal(String(value.whole), whole) : 'day' in value ? literal(value.day, namedNode(`${NS.xsd}date`)) : literal('true', namedNode(`${NS.xsd}boolean`)), changes);
  }

  /** The role a new version is owned by: the one that owns the version before it, or else the first owning role of whoever drafted it. */
  private overviewOwner(draft: BriefingDraft, drafter?: string): string {
    const owners = briefingOwners(this.graph.store, draft.type);
    const before = briefingOf(this.graph.store, draft.type, draft.role)?.versions.at(-1)?.version;
    const was = before && this.q(`SELECT ?o WHERE { <${before}> p:owner ?o }`)[0]?.o;
    return owners.find((o) => o === was) ?? owners.find((o) => drafter && this.roles({ person: drafter }).includes(o)) ?? owners[0];
  }

  /** A draft written as the version it would become, on a working copy, and checked as any briefing is. */
  private writeOverview(work: Graph, draft: BriefingDraft, drafter: string | undefined, changes: Change[]): WrittenVersion & { problems: OverviewPreview['problems']; read: BriefingQuestion[] } {
    const ends = (t: string) => this.ends(t);
    const written = writeVersion(work.store, ends, draft, { namespace: this.world().namespace, owner: this.overviewOwner(draft, drafter), day: this.today() }, this.writing(work, changes));
    const { questions, own, ofQuestion } = checkVersion(work.store, ends, written.briefing, written.version);
    return { ...written, read: questions, problems: { draft: own, questions: written.questions.map((q) => ofQuestion.get(q) ?? []) } };
  }

  private triedOverview(draft: BriefingDraft, drafter: string) {
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    try {
      return this.writeOverview(work, draft, drafter, []);
    } finally {
      freeStore(work.store);
    }
  }

  /** Why a draft can no longer follow what it was started from, when the briefing has moved on since. */
  private overviewMoved(draft: BriefingDraft): string[] {
    const own = briefingOf(this.graph.store, draft.type, draft.role);
    const latest = own?.versions.at(-1);
    if (latest?.version === draft.after) return [];
    return [`How the ${this.labelIn(draft.role)} is briefed on ${this.typeLabels(draft.type).pluralLabel.toLowerCase()} has changed since this was started${latest ? `: ${own!.label} is now at version ${latest.number}` : ''}. Start again from the one in use.`];
  }

  /** A draft as given, for the type of an object and a role that reads it. */
  private overviewDraft(type: string, given: unknown): BriefingDraft {
    const draft = parseDraft(given);
    if ('problems' in draft) throw new GatewayError(400, draft.problems);
    if (draft.type !== type) throw new GatewayError(400, ['The draft is for another type of object']);
    if (!this.briefedRoles(type).some((r) => r.role === draft.role)) throw new GatewayError(400, ['Choose a role that reads these objects']);
    return draft;
  }

  /**
   * A draft seen as an overview of an object, beside the one its role is given now, with what the person themselves may
   * read (spec 3.3, Previewed on real objects). What each counts is a read, recorded as one. Nothing in the graph changes.
   */
  async previewOverview(principal: Principal, idOrIri: string, given: unknown): Promise<OverviewPreview> {
    const { object, type } = this.overviewOf(principal, idOrIri);
    const draft = this.overviewDraft(type, given);
    const { label, version, number, read, problems } = this.triedOverview(draft, principal.person);
    const source = this.briefingSource(principal, [draft.role]);
    const seen = async (b: BriefingInForce) => {
      const { view, counted } = await new Briefing(source, object, type, [b]).view();
      const shown: BriefingView = { briefings: [{ label: b.label, version: b.number, reference: b.reference, adapts: b.adapts, ...(b.role ? { role: this.labelIn(b.role) } : {}) }], ...view, ...(this.effective(principal).holdings.some((h) => h.scoped) ? { scoped: true } : {}) };
      return { shown, counted };
    };
    const now = this.givenNow(type, draft.role);
    const drafted = await seen({ briefing: version, label, version, number, reference: false, adapts: now?.adapts ?? label, role: draft.role, questions: read });
    const inUse = now && (await seen(now));
    this.recordCounted(principal, object, [...new Set([...drafted.counted, ...(inUse?.counted ?? [])])]);
    return { draft: drafted.shown, ...(inUse ? { now: inUse.shown } : {}), problems };
  }

  /** What a model is given to draft a briefing: the ontology in its own words, how many objects each path reaches, and never a record. */
  private overviewRequest(principal: Principal, type: string, role: string): { request: BriefingRequest; names: ShortNames; material: BriefingMaterial; after?: string; guidance: string } {
    const now = this.givenNow(type, role);
    const inUse = now && !now.reference ? now.questions.map(asDraftQuestion) : [];
    const material = this.overviewMaterial(principal, type, role, inUse);
    const names = new ShortNames();
    const adapts = this.q(`SELECT ?b ?l WHERE { ?b a p:Briefing ; rdfs:label ?l FILTER NOT EXISTS { ?b p:adaptsBriefing ?x } }`).find((b) => b.b === `${NS.p}${this.referenceOf(type)}`)!;
    const reference = this.q(`SELECT ?g WHERE { ?v p:versionOfBriefing <${adapts.b}> ; p:guidance ?g ; p:approvedOn ?on } ORDER BY DESC(?on) LIMIT 1`)[0]?.g ?? '';
    const guidance = now ? (this.q(`SELECT ?g WHERE { <${now.version}> p:guidance ?g } LIMIT 1`)[0]?.g ?? '') : '';
    const after = briefingOf(this.graph.store, type, role)?.versions.at(-1)?.version;
    // A question in use that reads what the person may not is left as it is, and not told.
    const told = inUse.filter((q) => !outsideMaterial(material, q).length);
    const used = now && this.useOf(principal, { type, role, version: now.version });
    // Of its use too, only what it is told of: the questions it is given, and the types it may choose from.
    const use = used && {
      visits: used.visits,
      figures: used.figures.filter((f) => now.reference || told.some((q) => q.label === f.label)).map((f) => ({ label: f.label, visitsWithSomethingToOpen: f.shown, opened: f.opened })),
      visitsAsking: used.asked,
      askedAbout: used.about.filter((t) => material.types.some((m) => m.iri === t.type)).map((t) => ({ name: names.short(t.type), label: t.pluralLabel, visits: t.visits })),
    };
    return {
      names, material, guidance: guidance || reference, ...(after ? { after } : {}),
      request: { material: writtenMaterial(material, names), reference: { label: adapts.l, guidance: reference }, ...(now && !now.reference ? { inUse: { guidance, questions: told.map((q) => writtenQuestion(q, names)) } } : {}), ...(use ? { use } : {}), limits: DRAFTING_LIMITS },
    };
  }

  private referenceOf(type: string) {
    return referenceFor(this.graph.store, (t) => this.ends(t), type);
  }

  private async askForOverview(request: BriefingRequest) {
    const model = this.options.briefingModel;
    if (!model) throw new GatewayError(400, ['No model is connected, so an overview is written by hand']);
    try {
      return await model.write(request);
    } catch (error) {
      console.warn('The model could not draft an overview.', error instanceof Error ? error.message : error);
      throw new GatewayError(502, [withCause('The model could not draft it. What you have is as it was.', error)]);
    }
  }

  /** A model's questions as a draft's, each with what is wrong with it: names it was not given, and what fails the briefing's own checks. */
  private readOverview(principal: Principal, about: { type: string; role: string; material: BriefingMaterial; names: ShortNames }, guidance: string, written: { questions: Parameters<typeof readWritten>[0][] }) {
    const { type, role, material, names } = about;
    const questions = written.questions.map((w) => {
      const { question, problems } = readWritten(w, names);
      const parsed = parseDraft({ type, role, guidance: '', questions: [question] });
      if ('problems' in parsed) return { label: w.label, problems: [...problems, ...parsed.problems] };
      return { label: w.label, question: parsed.questions[0], problems: [...problems, ...outsideMaterial(material, parsed.questions[0])] };
    });
    // Each that named only what it was given is held to the check every briefing is held to.
    const toCheck = questions.filter((q) => q.question && !q.problems.length);
    const tried = this.triedOverview({ type, role, guidance, questions: toCheck.map((q) => q.question!) }, principal.person);
    toCheck.forEach((q, i) => q.problems.push(...tried.problems.questions[i]));
    return { questions, own: tried.problems.draft };
  }

  /**
   * Asks the connected model for a briefing for a role on an object's type (spec 3.3, Drafted by a model). It is checked
   * before it is shown, and drafted again with why it did not pass, at most three times; what still fails is left out and
   * said. Nothing in the graph changes, and nothing is kept.
   */
  async draftOverview(principal: Principal, idOrIri: string, role: string): Promise<DraftedOverview> {
    const { type } = this.overviewOf(principal, idOrIri);
    if (!this.briefedRoles(type).some((r) => r.role === role)) throw new GatewayError(400, ['Choose a role that reads these objects']);
    const { request, names, material, after, guidance: before } = this.overviewRequest(principal, type, role);
    let refused: BriefingRequest['refused'];
    for (let asked = 1; ; asked++) {
      const written = await this.askForOverview({ ...request, ...(refused ? { refused } : {}) });
      const { questions, own } = this.readOverview(principal, { type, role, material, names }, written.guidance.trim(), written);
      const problems = [...own, ...questions.flatMap((q) => q.problems)];
      if (problems.length && asked < DRAFTS_ASKED) {
        refused = { guidance: written.guidance, questions: written.questions, problems };
        continue;
      }
      const kept: DraftQuestion[] = [];
      const leftOut = questions.filter((q) => q.problems.length || !q.question).map((q) => ({ label: q.label, problems: q.problems }));
      for (const { question, problems: wrong } of questions) {
        if (!question || wrong.length) continue;
        if (kept.filter((k) => k.tier === question.tier).length < TIER_LIMIT[question.tier]) kept.push(question);
        else leftOut.push({ label: question.label, problems: [`At most ${TIER_LIMIT[question.tier]} fit where it was put`] });
      }
      if (!kept.length) throw new GatewayError(502, ['Nothing the model drafted passed the platform’s checks. What you have is as it was.', ...leftOut.flatMap((l) => l.problems).slice(0, 5)]);
      const guidance = parseDraft({ type, role, guidance: written.guidance, questions: [] });
      return { draft: { type, role, ...(after ? { after } : {}), guidance: ('problems' in guidance ? '' : guidance.guidance) || before, questions: kept }, leftOut, model: written.model };
    }
  }

  /** Asks the model for one question of a draft again, by what the person said is wrong with it (spec 3.3, Previewed on real objects). */
  async redraftQuestion(principal: Principal, idOrIri: string, given: unknown, at: number, said: string): Promise<{ question: DraftQuestion; model: string }> {
    const { type } = this.overviewOf(principal, idOrIri);
    const draft = this.overviewDraft(type, given);
    const question = draft.questions[at];
    if (!question) throw new GatewayError(400, ['Say which question']);
    if (!said.trim() || said.length > 1000) throw new GatewayError(400, ['Say what is wrong with it, in a sentence or two']);
    const { request, names, material } = this.overviewRequest(principal, type, draft.role);
    const change = { question: writtenQuestion(question, names), said: said.trim(), others: draft.questions.filter((_, i) => i !== at).map((q) => q.label) };
    let refused: BriefingRequest['refused'];
    for (let asked = 1; ; asked++) {
      const written = await this.askForOverview({ ...request, change, ...(refused ? { refused } : {}) });
      const [found] = this.readOverview(principal, { type, role: draft.role, material, names }, 'One question.', { questions: written.questions.slice(0, 1) }).questions;
      const problems = found ? found.problems : ['It gave no question'];
      if (found?.question && !problems.length) return { question: found.question, model: written.model };
      if (asked >= DRAFTS_ASKED) throw new GatewayError(502, ['The model’s question did not pass the platform’s checks, so yours is as it was.', ...problems.slice(0, 5)]);
      refused = { guidance: '', questions: written.questions.slice(0, 1), problems };
    }
  }

  /**
   * Sends a draft for approval (spec 3.3, Approved as structure is): a proposed change set with one operation, change an
   * overview, which holds the type, the role and the whole draft. Nobody's overview uses it until it is applied.
   */
  proposeOverview(principal: Principal, idOrIri: string, given: unknown): Promise<CommitResult> {
    return this.enqueue(async () => {
      const { type } = this.overviewOf(principal, idOrIri);
      const draft = this.overviewDraft(type, given);
      const { blocked } = this.overviewSending(principal, type);
      const tried = this.triedOverview(draft, principal.person);
      const now = this.givenNow(type, draft.role);
      const nothing = now && !now.reference && now.role && draft.guidance === this.q(`SELECT ?g WHERE { <${now.version}> p:guidance ?g }`)[0]?.g && JSON.stringify(now.questions.map(asDraftQuestion)) === JSON.stringify(tried.read.map(asDraftQuestion));
      const problems = [...blocked, ...this.overviewMoved(draft), ...tried.problems.draft, ...tried.problems.questions.flat(), ...(nothing ? ['It is the same as the one in use'] : [])];
      if (problems.length) throw new GatewayError(400, [...new Set(problems)]);
      const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
      const changes: Change[] = [];
      const changeSet = this.mint(work, `${NS.p}ChangeSet`, changes);
      this.set(work, changeSet, `${NS.p}changeSetStatus`, namedNode(`${NS.p}ChangeSetStatus-proposed`), changes, false);
      this.set(work, changeSet, `${NS.p}changeSummary`, literal(`Brief the ${this.labelIn(draft.role)} on ${this.typeLabels(type).pluralLabel.toLowerCase()}, version ${tried.number}.`), changes, false);
      const op = this.mint(work, `${NS.p}Operation`, changes);
      this.set(work, op, `${NS.p}operationOf`, namedNode(changeSet), changes, false);
      this.set(work, op, `${NS.p}operationKind`, namedNode(`${NS.p}OperationKind-changeBriefing`), changes, false);
      this.set(work, op, `${NS.p}onBriefingOf`, namedNode(type), changes, false);
      this.set(work, op, `${NS.p}briefedRole`, namedNode(draft.role), changes, false);
      this.set(work, op, `${NS.p}briefingDraft`, literal(JSON.stringify(draft)), changes, false);
      work.dataset = defaultGraphDataset(work.store);
      const invalid = await validateData(work);
      if (invalid.length) throw new GatewayError(400, invalid);
      return this.commitPlanned(principal, changeSet, `${NS.p}ProposeOverview`, work, changes, [changeSet, op]);
    });
  }

  /** The overview a change set would put in use, for an owner of its type to look at on real objects before deciding (spec 3.3, Who approves it). */
  proposedOverview(principal: Principal, idOrIri: string): ProposedOverview {
    this.authorize(principal);
    const changeSet = this.resolveFor(principal, idOrIri);
    if (!this.canRead(principal, this.typeOf(changeSet).type)) throw new GatewayError(403, ['Your role cannot read this object']);
    const op = this.operationsOf(changeSet).find((o) => o.draft);
    if (!op) throw new GatewayError(404, ['It changes no overview']);
    if (!this.mayWriteOverview(principal, op.briefed)) throw new GatewayError(403, [`Only an owner of ${this.typeLabels(op.briefed).pluralLabel.toLowerCase()} sees it as an overview`]);
    return { draft: this.draftOf(op.draft), ...this.typeLabels(op.briefed), roleLabel: this.labelIn(op.briefedRole), objects: this.find(principal, op.briefed) };
  }

  /** A draft as an operation holds it. It was checked when it was sent, and is taken apart again all the same. */
  private draftOf(held: string): BriefingDraft {
    let given: unknown;
    try {
      given = JSON.parse(held);
    } catch {
      throw new GatewayError(400, ['The operation’s draft cannot be read']);
    }
    const draft = parseDraft(given);
    if ('problems' in draft) throw new GatewayError(400, draft.problems);
    return draft;
  }

  private labelIn(iri: string): string {
    return this.q(`SELECT ?l WHERE { { <${iri}> skos:prefLabel ?l } UNION { <${iri}> rdfs:label ?l } } LIMIT 1`)[0]?.l ?? iri;
  }

  /** Records what an overview counted: for a person, the objects of types that hold personal data, as one read; for an agent, each object given. */
  private recordCounted(principal: Principal, object: string, counted: string[]) {
    if (this.isAgent(principal)) return this.recordAgentReads(principal, [object, ...counted]);
    const personal = counted.length ? this.q(`SELECT DISTINCT ?o WHERE { VALUES ?o { ${counted.map((o) => `<${o}>`).join(' ')} } ?o a ?t . ?t p:holdsPersonalData true } ORDER BY ?o`).map((r) => r.o) : [];
    if (personal.length) this.recordRead(principal, ...personal);
  }

  /**
   * Every task open now on these objects, by type: the principal's own, or held by others, with their roles (spec 5.4,
   * Next steps, Handed on). A task the platform cannot run yet waits for nobody, so it is left out.
   */
  private async tasksOn(principal: Principal, objects: Map<string, string[]>): Promise<OpenTask[]> {
    const validator = validatorFor(this.graph);
    const people = this.q(`SELECT ?person WHERE { ?person a p:Person } ORDER BY ?person`).map((r) => ({ person: r.person })).filter((p) => p.person !== principal.person);
    const canonical = new Map<string, string>();
    const roleOf = (h: string) => {
      if (!canonical.has(h)) canonical.set(h, this.q(`SELECT ?r WHERE { <${h}> p:variantOf ?r }`)[0]?.r ?? h);
      return canonical.get(h)!;
    };
    const tasks: OpenTask[] = [];
    for (const [type, among] of objects) {
      for (const m of this.taskMethods(type)) {
        const preconditions = this.preconditionsOf(m.method);
        const able = people.filter((p) => this.effective(p).running(m.method, type).length);
        for (const o of among) {
          if ((await conformanceProblems(this.graph, o, preconditions, validator)).length) continue;
          const mine = this.mayRunNow(principal, o, m.method);
          const roles = mine ? [] : able.filter((p) => !this.ownerBlocks(p, o, m.method).length).flatMap((p) => this.effective(p).running(m.method, type, this.inScope(p, o)).map((h) => roleOf(h.iri)));
          tasks.push({ object: o, type, method: m.method, label: m.label, mine, roles: [...new Set(roles)] });
        }
      }
    }
    return tasks;
  }

  // ---------------------------------------------------------------- reads

  /** Whether a node is an object of an object type with an identifier, rather than a value or a record. */
  private isObjectNode(node: string): boolean {
    return ask(this.graph.store, `ASK { <${node}> p:identifier ?id ; a ?t . ?t a p:ObjectType }`);
  }

  /** Resolves an object IRI or identifier, such as SC-003, to its IRI. */
  resolve(idOrIri: string): string {
    if (idOrIri.includes('://')) return idOrIri;
    const match = this.q(`SELECT ?o WHERE { ?o p:identifier ${JSON.stringify(idOrIri)} }`);
    if (!match.length) throw new GatewayError(404, [`No object ${idOrIri}`]);
    return match[0].o;
  }

  private typeOf(object: string): { type: string; typeLabel: string } {
    const rows = this.q(`SELECT ?type ?typeLabel WHERE { <${object}> a ?type . ?type a p:ObjectType ; rdfs:label ?typeLabel }`);
    if (!rows.length) throw new GatewayError(404, [`No object ${object}`]);
    return rows[0] as { type: string; typeLabel: string };
  }

  /** Whether some holding reaches the type (spec 3.3); for one object, use its own scope through visible and hidden. */
  private canRead(principal: Principal, type: string): boolean {
    return this.effective(principal).reaches(type);
  }

  /** A type's names, singular and plural, as people read them, for a list of its objects (spec 5.1). */
  describeType(principal: Principal, type: string): { type: string; label: string; pluralLabel: string } {
    this.authorize(principal);
    if (!ask(this.graph.store, `ASK { <${type}> a p:ObjectType }`)) throw new GatewayError(404, ['No such type']);
    if (!this.canRead(principal, type)) throw this.isAgent(principal) ? new GatewayError(404, ['No such type']) : new GatewayError(403, ['Your role cannot read this type']);
    const { typeLabel, pluralLabel } = this.typeLabels(type);
    return { type, label: typeLabel, pluralLabel };
  }

  find(principal: Principal, type: string, state: Record<string, string> = {}): ObjectSummary[] {
    this.authorize(principal);
    if (!this.canRead(principal, type)) throw this.isAgent(principal) ? new GatewayError(404, ['No such type']) : new GatewayError(403, ['Your role cannot read this type']);
    const filters = Object.entries(state).map(([dim, value]) => `?o <${dim}> <${value}> .`).join(' ');
    const found = this.q(`SELECT ?o WHERE { ?o a <${type}> ; p:identifier ?id . ${filters} ${this.scopeFilter(principal, '?o')} } ORDER BY ?id`).map((r) => this.summary(r.o));
    this.recordAgentReads(principal, found.map((o) => o.iri));
    return found;
  }

  /** Every object an outside agent is given is a read, recorded as one (spec 3.4, Outside agents, Audit). */
  private recordAgentReads(principal: Principal, objects: string[]) {
    if (this.isAgent(principal)) for (const o of objects) this.recordRead(principal, o);
  }

  private summary(object: string): ObjectSummary {
    const { type, typeLabel } = this.typeOf(object);
    const identifier = this.q(`SELECT ?id WHERE { <${object}> p:identifier ?id }`)[0]?.id ?? object;
    const state = Object.fromEntries(
      this.q(`SELECT ?dim ?value WHERE { ?d p:dimensionOf <${type}> ; rdfs:label ?dim . <${object}> ?d ?v . ?v skos:prefLabel ?value }`).map((r) => [r.dim, r.value]),
    );
    const pluralLabel = this.q(`SELECT ?l WHERE { <${type}> p:pluralLabel ?l }`)[0]?.l ?? typeLabel;
    const title = titleOf(this.graph.store, object) ?? typeLabel;
    return { iri: object, identifier, type, typeLabel, title, pluralLabel, state, ...this.lifecycleOf(object, type) };
  }

  /** A type's lifecycle, with its values: the first dimension methods move. One chosen on create classifies the object, and is no journey (spec 5.3). */
  private lifecycleDimensionOf(type: string): { d: string; label: string; scheme: string } | undefined {
    const d = lifecycleDimension(this.graph.store, type);
    const dim = d && this.q(`SELECT ?label ?scheme WHERE { <${d}> rdfs:label ?label ; p:valuesFrom ?scheme }`)[0];
    return d && dim ? { d, label: dim.label, scheme: dim.scheme } : undefined;
  }

  /** The object's stage along its lifecycle, with every stage in order. */
  private lifecycleOf(object: string, type: string): { lifecycle?: ObjectSummary['lifecycle'] } {
    const dim = this.lifecycleDimensionOf(type);
    if (!dim) return {};
    const stages = this.q(`SELECT ?v ?label WHERE { ?v skos:inScheme <${dim.scheme}> ; skos:prefLabel ?label ; p:order ?o FILTER NOT EXISTS { ?v p:valueStatus p:ValueStatus-deprecated } } ORDER BY ?o`);
    const value = this.q(`SELECT ?v WHERE { <${object}> <${dim.d}> ?v }`)[0]?.v;
    const position = stages.findIndex((s) => s.v === value);
    if (position < 0) return {};
    return { lifecycle: { dimension: dim.label, stage: stages[position].label, position, stages: stages.map((s) => s.label) } };
  }

  /**
   * An object's journey (spec 5.1, Journey). The lifecycle's values in order are the main path, apart from exits
   * (`p:exit`). The object's commits say which stages it entered: a stage before the current one that it never entered,
   * after its first recorded value, was skipped; stages before its first recorded value, as in a seed graph, are taken as
   * passed. At an exit, the journey runs to the stage it left from, by its history or else the ontology (`p:exitFrom`),
   * then ends at the exit; when neither says, the main path's stages are not known.
   */
  private journeyOf(object: string, type: string): Journey | undefined {
    const dim = this.lifecycleDimensionOf(type);
    if (!dim) return undefined;
    const values = this.q(`SELECT ?v ?label ?exit ?from WHERE { ?v skos:inScheme <${dim.scheme}> ; skos:prefLabel ?label ; p:order ?o .
        OPTIONAL { ?v p:exit ?exit } OPTIONAL { ?v p:exitFrom ?from } } ORDER BY ?o`);
    const main = values.filter((v) => v.exit !== 'true');
    if (main.length < 2) return undefined;
    const current = this.q(`SELECT ?v WHERE { <${object}> <${dim.d}> ?v }`)[0]?.v;
    const at = values.find((v) => v.v === current);
    if (!at) return undefined;

    // The object's own changes to its lifecycle, oldest first, as its commits recorded them.
    const history = this.q(`SELECT ?old ?new WHERE { GRAPH ?commit { ?commit a p:Commit ; prov:startedAtTime ?at ; p:change ?ch .
        ?ch p:changedSubject <${object}> ; p:changedProperty <${dim.d}> . OPTIONAL { ?ch p:oldValue ?old } OPTIONAL { ?ch p:newValue ?new } } }
        ORDER BY ?at STRLEN(STR(?commit)) ?commit`);
    const entered = new Set(history.flatMap((h) => [h.old, h.new]).filter(Boolean));
    const first = history.length ? (history[0].old ?? history[0].new) : current;
    const firstIndex = main.findIndex((v) => v.v === first);
    const before = (i: number): JourneyStatus => (entered.has(main[i].v) || !history.length || (firstIndex >= 0 && i < firstIndex) ? 'passed' : 'skipped');

    if (at.exit !== 'true') {
      const index = main.findIndex((v) => v.v === current);
      return {
        dimension: dim.label,
        steps: main.map((v, i) => ({ stage: v.label, status: i < index ? before(i) : i === index ? 'current' : 'upcoming' })),
      };
    }
    // At an exit: where it left the main path, by its own history, or else by the ontology.
    const left = [...history].reverse().find((h) => h.new === current)?.old ?? at.from;
    const leftIndex = main.findIndex((v) => v.v === left);
    const path = leftIndex < 0
      ? main.map((v) => ({ stage: v.label, status: 'unknown' as const }))
      : main.slice(0, leftIndex + 1).map((v, i) => ({ stage: v.label, status: i === leftIndex ? ('passed' as const) : before(i) }));
    return { dimension: dim.label, steps: [...path, { stage: at.label, status: 'current', exit: true }] };
  }

  read(principal: Principal, idOrIri: string): ObjectView {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    const view = this.view(principal, object);
    // Personal data is audited for everyone; every read by an outside agent is data leaving the platform (spec 3.4).
    if (this.isAgent(principal) || ask(this.graph.store, `ASK { <${view.type}> p:holdsPersonalData true }`)) this.recordRead(principal, object);
    return view;
  }

  /** The world description an object holds, read as the principal may read the object: what its Preview opens (spec 3.4, Many worlds). */
  worldDescription(principal: Principal, idOrIri: string): { object: string; text: string } {
    const { object, text } = this.describedBy(principal, idOrIri);
    return { object, text };
  }

  /** The world description an object offers Preview of, read as the principal, and the object that holds it. */
  private describedBy(principal: Principal, idOrIri: string): { object: string; holder: string; text: string } {
    const view = this.read(principal, idOrIri);
    const text = this.q(`SELECT ?d WHERE { <${view.iri}> p:worldDescription ?d } LIMIT 1`)[0]?.d;
    if (text !== undefined) return { object: view.iri, holder: view.iri, text };
    // Or the one held by the object it reaches, such as a project's world model version (spec 3.1, Looks), read as the principal.
    const along = this.q(`SELECT ?along WHERE { <${view.type}> p:describedAlong ?along }`)[0]?.along;
    const held = along ? this.q(`SELECT ?held WHERE { <${view.iri}> <${along}> ?held }`)[0]?.held : undefined;
    if (held) return { ...this.describedBy(principal, held), object: view.iri };
    throw new GatewayError(400, [`${view.identifier} holds no world description to preview`]);
  }

  /**
   * The look an object's preview is shown in (spec 3.1, Looks): its own, or the first along its type's p:lookAlong that
   * reaches an object holding one, read as the principal. Undefined when it has none.
   */
  lookOf(principal: Principal, idOrIri: string): Look | undefined {
    const holder = this.lookHolder(principal, idOrIri);
    return holder ? this.lookAt(holder) : undefined;
  }

  /** The object holding the look an object is shown in, read as the principal, or undefined when it has none. */
  private lookHolder(principal: Principal, idOrIri: string): string | undefined {
    const view = this.read(principal, idOrIri);
    const holders = [view.iri];
    const list = this.q(`SELECT ?l WHERE { <${view.type}> p:lookAlong ?l }`)[0]?.l;
    if (list) {
      // In the list's order: the first that holds a look is the one it is shown in, such as a version held on before the variation.
      for (const rel of listMembers(this.graph.store, list)) {
        holders.push(...this.q(`SELECT ?t WHERE { <${view.iri}> <${rel}> ?t }`).map((r) => r.t));
      }
    }
    const holder = holders.find((h) => ask(this.graph.store, `ASK { <${h}> p:brandColor ?c }`));
    if (!holder) return undefined;
    if (holder !== view.iri) this.read(principal, holder);
    return holder;
  }

  /**
   * What a publish builds (spec 3.4, Publishing a world): the world the object offers Preview of, in the look it is shown
   * in, as each is now, read as the principal; the record is linked to the objects that held them.
   */
  private publishing(principal: Principal, object: string, record: string, work: Graph, changes: Change[]): Publishing {
    const described = this.describedBy(principal, object);
    const lookHolder = this.lookHolder(principal, object);
    const look = lookHolder ? this.lookAt(lookHolder) : undefined;
    const from = [described.holder, ...(lookHolder ? [lookHolder] : [])];
    for (const h of from) this.set(work, record, `${NS.p}builtFrom`, namedNode(h), changes, false);
    const id = (iri: string) => this.q(`SELECT ?id WHERE { <${iri}> p:identifier ?id }`)[0]?.id ?? iri;
    return { record, folder: id(object), description: described.text, ...(look ? { look } : {}), builtFrom: from.map(id) };
  }

  /** Builds and commits a package, through the deployment's publisher; refused with the reasons a person reads. */
  private async publishPackage(principal: Principal, method: string, object: string, inputs: Map<string, Term>, p: Publishing, at: Date): Promise<PublishedCommit> {
    const publish = this.options.publish;
    if (!publish) throw new GatewayError(400, [NO_PUBLISHING_REPOSITORY]);
    const label = (iri: string) => this.q(`SELECT ?l WHERE { <${iri}> rdfs:label ?l }`)[0]?.l;
    // The message names the object, why it was published, from the method's inputs given in words, and who published it.
    const why = this.q(`SELECT ?input ?label WHERE { <${method}> p:input ?input . ?input rdfs:label ?label OPTIONAL { ?input p:order ?order } } ORDER BY ?order ?label`)
      .map((i) => ({ label: i.label, value: inputs.get(i.input) }))
      .filter((i) => i.value?.termType === 'Literal')
      .map((i) => `${i.label}: ${i.value!.value}`);
    const who = (principal.person && label(principal.person)) ?? principal.person ?? 'someone';
    const title = titleOf(this.graph.store, object);
    const world = this.q(`SELECT ?t WHERE { ?o a owl:Ontology ; p:namespace ?n ; dcterms:title ?t }`)[0]?.t;
    const message = [`${label(method) ?? 'Publish'} ${p.folder}${title ? `: ${title}` : ''}`, '', ...why, ...(why.length ? [''] : []), `By ${who}${world ? `, in ${world}` : ''}.`].join('\n');
    try {
      return await publish({ folder: p.folder, description: p.description, ...(p.look ? { look: p.look } : {}), builtFrom: p.builtFrom, message, publishedAt: at });
    } catch (error) {
      if (error instanceof DescriptionError || error instanceof LookError) throw new GatewayError(400, error.reasons);
      if (error instanceof PublishError) throw new GatewayError(502, error.reasons);
      throw error;
    }
  }

  /** The look properties a node holds, read as they are; undefined unless it holds every one a look needs. */
  private lookAt(holder: string): Look | undefined {
    const v = this.q(`SELECT ?name ?logo ?dark ?color ?typeface ?radius ?density ?surfaces WHERE { <${holder}> p:productName ?name ; p:brandColor ?color ;
        p:typeface ?typeface ; p:cornerRadius ?radius ; p:density ?density ; p:surfaces ?surfaces
        OPTIONAL { <${holder}> p:logo ?logo } OPTIONAL { <${holder}> p:darkLogo ?dark } } LIMIT 1`)[0];
    if (!v) return undefined;
    const key = <T extends string>(iri: string) => iri.slice(iri.lastIndexOf('-') + 1) as T;
    return {
      productName: v.name,
      ...(v.logo ? { logo: v.logo } : {}),
      ...(v.dark ? { darkLogo: v.dark } : {}),
      brandColor: v.color,
      typeface: key<Look['typeface']>(v.typeface),
      cornerRadius: key<Look['cornerRadius']>(v.radius),
      density: key<Look['density']>(v.density),
      surfaces: key<Look['surfaces']>(v.surfaces),
    };
  }

  /** Whether the principal may read the object now, with nothing recorded: who a preview world opened from it admits. */
  mayRead(principal: Principal, idOrIri: string): boolean {
    try {
      this.authorize(principal);
      this.view(principal, this.resolveFor(principal, idOrIri));
      return true;
    } catch (error) {
      if (error instanceof GatewayError) return false;
      throw error;
    }
  }

  /** The models a preview world opened from this world is connected to: every one but asking (spec 3.4, Preview, in detail). */
  previewModels(): Pick<GatewayOptions, 'drafter' | 'searchModel' | 'askModel' | 'skillModel' | 'nextStepModel' | 'verdictModel' | 'briefingModel' | 'stepModel'> {
    const { drafter, searchModel, askModel, skillModel, nextStepModel, verdictModel, briefingModel, stepModel } = this.options;
    return Object.fromEntries(Object.entries({ drafter, searchModel, askModel, skillModel, nextStepModel, verdictModel, briefingModel, stepModel }).filter(([, m]) => m !== undefined));
  }

  /** An object as the principal may see it, with nothing recorded: reads and searches decide what to audit. */
  private view(principal: Principal, object: string): ObjectView {
    const summary = this.summary(object);
    if (!this.visible(principal, object) || (!this.canRead(principal, summary.type) && this.isAgent(principal))) throw new GatewayError(404, [`No object ${summary.identifier}`]);
    if (!this.canRead(principal, summary.type)) throw new GatewayError(403, ['Your role cannot read this object']);
    // This object's own hidden set: within the principal's scope every holding applies, outside it only unscoped ones.
    const hidden = this.hidden(principal, object);
    if (hidden.has(summary.type)) throw new GatewayError(404, [`No object ${summary.identifier}`]);
    for (const { prop, shape } of this.q(`SELECT ?prop ?shape WHERE { ?rule p:hides ?prop ; p:hiddenWhen ?shape }`)) {
      if (this.conformsSync(object, shape)) hidden.add(prop);
    }
    const unreadableTypes = this.hidden(principal);
    const links: RelationshipEnd[] = this.ends(summary.type)
      .filter((end) => !unreadableTypes.has(end.type))
      .map((end) => {
        const pattern = end.direction === 'out' ? `<${object}> <${end.relationship}> ?o` : `?o <${end.relationship}> <${object}>`;
        const objects = this.q(`SELECT ?o WHERE { ${pattern} . ?o a <${end.type}> ; p:identifier ?id ${this.scopeFilter(principal, '?o')} } ORDER BY ?id`).map((r) => this.summary(r.o));
        return { ...end, objects, ...(end.kind === 'contains' && !end.one && this.mayCreate(principal, end.type) ? { canAdd: true } : {}) };
      });
    // Coded values show their labels, people their names; a property with several values shows them all, in order.
    const properties: Record<string, string> = {};
    // A property reads as its own label, or else as its type's shape names it, such as a measure component's plausible range.
    const webAddresses: Record<string, string[]> = {};
    for (const r of this.q(`SELECT ?prop ?label ?value ?valueLabel ?dt WHERE { <${object}> ?prop ?value . BIND(DATATYPE(?value) AS ?dt)
          OPTIONAL { ?prop rdfs:label ?own } OPTIONAL { ?shape (sh:targetClass|p:describes) <${summary.type}> ; sh:property ?ps . ?ps sh:path ?prop ; sh:name ?named }
          BIND(COALESCE(?own, ?named) AS ?label) FILTER(BOUND(?label))
          OPTIONAL { ?value skos:prefLabel ?valueLabel } OPTIONAL { ?value a p:Person ; rdfs:label ?valueLabel } OPTIONAL { ?value p:identifier ?valueLabel } OPTIONAL { ?value p:order ?order }
          FILTER (NOT EXISTS { ?prop a p:Relationship } || EXISTS { ?value a p:Person }) FILTER NOT EXISTS { ?prop a p:StateDimension } FILTER(?prop NOT IN (${NOT_READ_AS_PROPERTIES})) } ORDER BY ?label ?order ?value`)) {
      if (hidden.has(r.prop)) continue;
      // A logo reads as what it is, not its text; the preview shows it (spec 3.1, Looks).
      const value = r.prop === `${NS.p}logo` ? logoLabel(r.value) : (r.valueLabel ?? r.value);
      properties[r.label] = properties[r.label] ? `${properties[r.label]}, ${value}` : value;
      if (r.dt === `${NS.xsd}anyURI`) (webAddresses[r.label] ??= []).push(r.value);
    }
    const last = this.q(`SELECT ?commit ?method ?methodLabel ?person ?personName ?at WHERE { GRAPH ?commit {
        ?commit a p:Commit ; p:method ?method ; p:target <${object}> ; prov:wasAssociatedWith ?person ; prov:startedAtTime ?at } .
        OPTIONAL { ?method rdfs:label ?methodLabel } OPTIONAL { ?person rdfs:label ?personName } } ORDER BY DESC(?at) DESC(STRLEN(STR(?commit))) DESC(?commit) LIMIT 1`)[0];
    const lastChange = last && { commit: last.commit, method: last.method, methodLabel: last.methodLabel ?? last.method, person: last.person, personName: last.personName ?? last.person, at: last.at };
    const domainLabel = this.q(`SELECT ?label WHERE { <${summary.type}> p:inDomain/rdfs:label ?label }`)[0]?.label ?? '';
    const deadline = this.deadlineOf(object);
    const journey = this.journeyOf(object, summary.type);
    // Values an outside agent wrote, by the latest commit that changed each property (spec 3.4, Outside agents, Exposure).
    const byOutsideAgents = Object.fromEntries(
      this.q(`SELECT DISTINCT ?label ?agentName WHERE {
          GRAPH ?c { ?c a p:Commit ; prov:wasAssociatedWith ?agent ; prov:startedAtTime ?at ; p:change ?ch . ?ch p:changedSubject <${object}> ; p:changedProperty ?prop ; p:newValue ?v }
          ?agent a p:Agent ; rdfs:label ?agentName . <${object}> ?prop ?v . ?prop rdfs:label ?label
          FILTER NOT EXISTS { GRAPH ?later { ?later a p:Commit ; prov:startedAtTime ?at2 ; p:change ?ch2 . ?ch2 p:changedSubject <${object}> ; p:changedProperty ?prop } FILTER(?at2 > ?at) } }`)
        .filter((r) => r.label in properties)
        .map((r) => [r.label, r.agentName]),
    );
    // Values always in an agent's own words, such as a proposal's reason.
    for (const r of this.q(`SELECT ?label ?agentName WHERE { ?prop p:inWordsOf ?by ; rdfs:label ?label . <${object}> ?prop ?v ; ?by ?agent . ?agent a p:Agent ; rdfs:label ?agentName }`)) {
      if (r.label in properties) byOutsideAgents[r.label] = r.agentName;
    }
    return {
      ...summary, domainLabel, urgency: this.urgencyOf(object), ...(deadline ? { deadline } : {}), links, properties, ...(journey ? { journey } : {}), ...(lastChange ? { lastChange } : {}),
      ...(Object.keys(byOutsideAgents).length ? { byOutsideAgents } : {}),
      ...(Object.keys(webAddresses).length ? { webAddresses } : {}),
      ...(this.isAgent(object) ? { activity: this.activityOf(object) } : {}),
      ...(summary.type === `${NS.p}SigningRequest` ? { signing: this.signingView(object) } : {}),
      ...(ask(this.graph.store, `ASK { { <${object}> p:worldDescription ?d } UNION { <${summary.type}> p:describedAlong ?along . <${object}> ?along ?held . ?held p:worldDescription ?d } }`) ? { offersPreview: true } : {}),
      ...(summary.type === `${NS.p}ChangeSet` && this.operationsOf(object).some((op) => op.draft && this.mayWriteOverview(principal, op.briefed)) ? { previewsOverview: true } : {}),
    };
  }

  /**
   * An outside agent's activity (spec 3.4, Outside agents, Audit): its commits and proposals, each with what it did, on what,
   * when and why, and its reads, newest first.
   */
  private activityOf(agent: string): AgentActivity {
    const idOf = (o: string) => this.q(`SELECT ?id WHERE { <${o}> p:identifier ?id }`)[0]?.id ?? o;
    const label = (o: string) => this.q(`SELECT ?l WHERE { <${o}> rdfs:label ?l }`)[0]?.l ?? o;
    const commits = this.q(`SELECT ?c ?method ?target ?at ?reason WHERE { GRAPH ?c { ?c a p:Commit ; prov:wasAssociatedWith <${agent}> ; p:method ?method ; p:target ?target ;
        prov:startedAtTime ?at OPTIONAL { ?c p:agentReason ?reason } } } ORDER BY DESC(?at) DESC(STRLEN(STR(?c))) DESC(?c)`);
    const reads = this.q(`SELECT ?target ?at WHERE { GRAPH ?g { ?r a p:Read ; prov:wasAssociatedWith <${agent}> ; p:target ?target ; prov:startedAtTime ?at } }
        ORDER BY DESC(?at) DESC(STRLEN(STR(?r))) DESC(?r)`);
    return {
      commits: commits.slice(0, 50).map((c) => {
        // A proposal reads as what it proposed, on the object it proposed it for.
        const proposed = this.q(`SELECT ?method ?on WHERE { <${c.target}> a p:AgentProposal ; p:proposedMethod ?method ; p:proposalTarget ?on }`)[0];
        const object = proposed?.on ?? c.target;
        return { what: proposed ? `Proposed: ${label(proposed.method)}` : label(c.method), object, objectIdentifier: idOf(object), at: c.at, ...(c.reason ? { reason: c.reason } : {}) };
      }),
      commitCount: commits.length,
      reads: reads.slice(0, 50).map((r) => ({ object: r.target, objectIdentifier: idOf(r.target), at: r.at })),
      readCount: reads.length,
    };
  }

  // ---------------------------------------------------------------- search (spec 5.2)

  /**
   * Search (spec 5.2): the query read against the ontology, then applied to what the principal may read. A result whose
   * personal data matched the query is a read of it, and is audited as one.
   */
  async search(principal: Principal, query: string, options: { limit?: number; understand?: 'model' | 'ontology'; within?: string[] } = {}): Promise<SearchResult> {
    // Within a list, every listed object that matches is a result (spec 5.2, Within a list).
    const within = options.within && new Set(options.within);
    const limit = options.limit ?? within?.size ?? 50;
    this.authorize(principal);
    const hidden = this.hidden(principal);
    // The structure's own objects (spec 3.7) are searched only by those who work in it, such as the Structure Steward, so a
    // search for "rash" finds cases, not the value that names the reaction.
    const inStructure = ask(this.graph.store, `ASK { ${this.rolesValues(principal)} ?role p:worksIn p:Structure }`);
    const types = this.q(`SELECT ?type ?label ?pluralLabel WHERE { ?type a p:ObjectType ; rdfs:label ?label ; p:pluralLabel ?pluralLabel
        ${inStructure ? '' : 'FILTER NOT EXISTS { ?type p:inDomain p:Structure }'} } ORDER BY ?label`)
      .filter((t) => !hidden.has(t.type)) as { type: string; label: string; pluralLabel: string }[];
    const readable = new Set(types.map((t) => t.type));
    const states = this.q(`SELECT ?dimension ?dimensionLabel ?type ?value ?label WHERE { ?dimension p:dimensionOf ?type ; rdfs:label ?dimensionLabel ; p:valuesFrom ?scheme .
        ?value skos:inScheme ?scheme ; skos:prefLabel ?label }`).filter((v) => readable.has(v.type)) as never;
    const identifiers = new Map(
      this.q(`SELECT ?o ?id ?type WHERE { ?o p:identifier ?id ; a ?type . ?type a p:ObjectType }`)
        .filter((r) => readable.has(r.type) && this.visible(principal, r.o))
        .map((r) => [normalize(r.id), { iri: r.o, identifier: r.id }]),
    );
    const vocabulary = { types, states, identifier: (w: string) => identifiers.get(w) };
    // A connected model understands the query, from the vocabulary only; without one, or if it fails, the ontology reading does.
    let interpretation = interpret(query, vocabulary);
    let understoodBy: SearchResult['understoodBy'] = { ontology: true };
    const model = options.understand !== 'ontology' ? this.options.searchModel : undefined;
    if (model && normalize(query)) {
      const mentioned = normalize(query)
        .split(/[^\p{L}\p{N}-]+/u)
        .map((w) => identifiers.get(w)?.identifier)
        .filter((id): id is string => Boolean(id));
      const person = { name: this.q(`SELECT ?name WHERE { <${principal.person}> rdfs:label ?name }`)[0]?.name ?? '', role: this.rolesLabel(principal) };
      const relationships = this.q(`SELECT DISTINCT ?l WHERE { ?r a p:Relationship ; rdfs:label ?l } ORDER BY ?l`).map((r) => r.l);
      try {
        const plan = await model.plan({
          query,
          person: { name: person?.name ?? '', role: person?.role ?? '' },
          types: types.map((t) => ({ iri: t.type, name: t.label, plural: t.pluralLabel })),
          states: (states as unknown as { dimension: string; dimensionLabel: string; type: string; value: string; label: string }[]).map((v) => ({
            iri: v.value,
            type: v.type,
            dimension: v.dimensionLabel,
            value: v.label,
          })),
          relationships,
          identifiers: [...new Set(mentioned)],
        });
        interpretation = this.checkPlan(plan, vocabulary);
        understoodBy = { model: model.model };
      } catch (error) {
        console.warn('The search model could not understand the query; reading it against the ontology instead.', error instanceof Error ? error.message : error);
        understoodBy = { ontology: true, reason: withCause('The model could not understand the search.', error) };
      }
    }
    // An identifier outside the list, such as a site's in a list of patients, means the listed objects linked to it.
    if (within && !interpretation.types.length && interpretation.identifiers.length && !interpretation.identifiers.some((i) => within.has(i.iri))) {
      const listed = new Set([...within].map((o) => this.typeOf(o).type));
      interpretation = { ...interpretation, types: types.filter((t) => listed.has(t.type)).map((t) => ({ type: t.type, label: t.label })) };
    }
    return this.match(principal, query, interpretation, understoodBy, limit, readable, within);
  }

  /** Applies an understood query to what the principal may read (spec 5.2): the core of search, shared with Ask. */
  private async match(
    principal: Principal,
    query: string,
    interpretation: Interpretation,
    understoodBy: SearchResult['understoodBy'],
    limit: number,
    readable: Set<string>,
    within?: ReadonlySet<string>,
  ): Promise<SearchResult> {
    const empty = { query, interpretation, results: [], total: 0, understoodBy };
    const understood = interpretation.types.length + interpretation.states.length + interpretation.identifiers.length + interpretation.words.length + (interpretation.mine ? 1 : 0);
    if (!understood) return empty;

    // Candidates: the identified objects, the objects of the types linked to them, or every object of the types.
    const wanted = interpretation.types.length ? interpretation.types.map((t) => t.type) : [...readable];
    const linked = interpretation.identifiers.length > 0 && interpretation.types.length > 0;
    let candidates: { iri: string; score: number; matched: string[] }[];
    if (linked) {
      candidates = interpretation.identifiers.flatMap((anchor) =>
        this.q(`SELECT DISTINCT ?o ?type WHERE { { <${anchor.iri}> ?r ?o } UNION { ?o ?r <${anchor.iri}> } ?r a p:Relationship . ?o a ?type . ?type a p:ObjectType }`)
          .filter((r) => wanted.includes(r.type))
          .map((r) => ({ iri: r.o, score: 60, matched: [`Linked to ${anchor.identifier}`] })),
      );
    } else if (interpretation.identifiers.length) {
      candidates = interpretation.identifiers.map((i) => ({ iri: i.iri, score: 100, matched: ['Identifier'] }));
    } else {
      candidates = wanted.flatMap((type) => this.q(`SELECT ?o WHERE { ?o a <${type}> }`).map((r) => ({ iri: r.o, score: interpretation.words.length ? 20 : 50, matched: [] })));
    }
    const seen = new Set<string>();
    candidates = candidates.filter((c) => !seen.has(c.iri) && seen.add(c.iri) && (!within || within.has(c.iri)) && this.visible(principal, c.iri));

    // Mine: work waiting for the principal on To do, or objects that name them in a person property (spec 5.2).
    if (interpretation.mine) {
      const waiting = new Set((await this.todo(principal)).map((i) => i.object.iri));
      const naming = new Map(
        this.q(`SELECT ?o ?label WHERE { ?o ?p <${principal.person}> . ?p rdfs:label ?label . ?o a ?t . ?t a p:ObjectType }`).map((r) => [r.o, r.label]),
      );
      candidates = candidates.filter((c) => waiting.has(c.iri) || naming.has(c.iri));
      for (const c of candidates) c.matched.unshift(waiting.has(c.iri) ? 'Yours: waiting for you' : `Yours: ${naming.get(c.iri)} you`);
    }

    // States: within a dimension any of the values understood; across dimensions, all of them.
    const byDimension = new Map<string, { values: Set<string>; label: string }>();
    for (const s of interpretation.states) {
      const entry = byDimension.get(s.dimension) ?? { values: new Set(), label: s.dimensionLabel };
      entry.values.add(s.value);
      byDimension.set(s.dimension, entry);
    }
    const typeLabel = new Map(interpretation.types.map((t) => [t.type, t.label]));
    const matches: { iri: string; score: number; matched: string[]; view: ObjectView; personal: boolean }[] = [];
    for (const c of candidates) {
      const view = this.view(principal, c.iri);
      const matched = [...c.matched];
      if (typeLabel.has(view.type)) matched.push(`Type: ${typeLabel.get(view.type)}`);
      if (byDimension.size) {
        const own = this.q(`SELECT ?d ?v WHERE { ?d p:dimensionOf <${view.type}> . <${c.iri}> ?d ?v }`);
        const relevant = [...byDimension.entries()].filter(([d]) => this.q(`SELECT ?t WHERE { <${d}> p:dimensionOf ?t }`)[0]?.t === view.type);
        if (!relevant.length || !relevant.every(([d, { values }]) => own.some((o) => o.d === d && values.has(o.v)))) continue;
        for (const [d, { label }] of relevant) matched.push(`${label}: ${own.filter((o) => o.d === d).map((o) => this.q(`SELECT ?l WHERE { <${o.v}> skos:prefLabel ?l }`)[0].l).join(', ')}`);
      }
      // Words: each must appear in what the principal may read; say where, preferring the identifier and state.
      let personal = false;
      if (interpretation.words.length) {
        const fields: [string, string][] = [
          ['Identifier', view.identifier],
          ...Object.entries(view.state).map(([k, v]) => [k, v] as [string, string]),
          ...Object.entries(view.properties).map(([k, v]) => [k, v] as [string, string]),
          ...view.links.map((l) => [l.label, l.objects.map((o) => o.identifier).join(', ')] as [string, string]),
        ];
        const all = fields.map(([, v]) => v).join(' ');
        if (!containsWords(all, interpretation.words)) continue;
        const hits = fields.filter(([, v]) => interpretation.words.some((w) => containsWords(v, [w])));
        for (const [k, v] of hits.slice(0, 2)) matched.push(k === 'Identifier' ? 'Identifier' : `${k}: ${v.length > 80 ? `${v.slice(0, 77).trimEnd()}…` : v}`);
        personal = hits.some(([k]) => k in view.properties);
        c.score += hits.some(([k]) => k === 'Identifier') ? 10 : 5;
      }
      matches.push({ ...c, matched, view, personal: personal && ask(this.graph.store, `ASK { <${view.type}> p:holdsPersonalData true }`) });
    }
    matches.sort((a, b) => b.score - a.score || a.view.identifier.localeCompare(b.view.identifier, undefined, { numeric: true }));
    const shown = matches.slice(0, limit);
    // Matching personal data is reading it (spec 5.2): audited as the principal's read.
    for (const m of shown) if (m.personal || this.isAgent(principal)) this.recordRead(principal, m.iri);
    return {
      query,
      interpretation,
      results: shown.map((m) => ({
        object: { iri: m.view.iri, identifier: m.view.identifier, type: m.view.type, typeLabel: m.view.typeLabel, title: m.view.title, pluralLabel: m.view.pluralLabel, state: m.view.state, ...(m.view.lifecycle ? { lifecycle: m.view.lifecycle } : {}) },
        matched: m.matched,
      })),
      total: matches.length,
      understoodBy,
    };
  }

  // ---------------------------------------------------------------- ask (spec 5.2, Asking a question)

  /** How many turns a question may take, tool calls included (spec 5.2: bounded). */
  static readonly ASK_STEPS = 12;

  /**
   * Ask (spec 5.2, Asking a question): a connected model answers from what the principal may read, through read-only
   * gateway tools run as the principal. The answer cites only objects the model read here. Without a model, or when it
   * fails or declines, the question is searched, and the result says why.
   */
  async ask(principal: Principal, question: string, earlier: AskTurn[] = [], about: string[] = [], within: string[] = []): Promise<AskResult> {
    this.authorize(principal);
    // The objects the question is asked from (spec 5.2, About an object): each must be one the principal may read.
    const objects = [...new Set(about)].slice(0, MAX_ABOUT).map((id) => {
      const object = this.resolveFor(principal, id);
      if (!this.canRead(principal, this.typeOf(object).type)) throw new GatewayError(403, [`You may not read ${id}`]);
      return this.summary(object);
    });
    // The list the question is asked within (spec 5.2, Within a list): the answer is which of its objects fit, and no other.
    const list = this.listed(principal, within, MAX_WITHIN);
    const inList = list.length ? new Set(list.map((o) => o.iri)) : undefined;
    // A short term is read against the ontology first; when that finds something, it is the answer, without a model.
    if (inList && normalize(question) && normalize(question).split(/\s+/).length <= SHORT_TERM_WORDS) {
      const search = await this.search(principal, question, { understand: 'ontology', within: [...inList] });
      if (search.total) return { question, search };
    }
    const model = this.options.askModel;
    // Without a model, a question about objects shows those objects; any other question is searched.
    const searchFor = objects.length ? objects.map((o) => o.identifier).join(' ') : question;
    const searched = async (reason?: string): Promise<AskResult> => ({ question, search: await this.search(principal, searchFor, inList ? { within: [...inList] } : {}), ...(reason ? { searched: reason } : {}) });
    if (!normalize(question)) return searched();
    const counted = (cited: ObjectSummary[] = []) => {
      if (this.isAgent(principal)) return;
      for (const o of objects) this.use.askedAbout(principal.person, o.iri, cited.filter((c) => c.iri !== o.iri).map((c) => c.type), this.today());
    };
    if (!model) counted();
    if (!model) return searched(objects.length ? 'No model is connected to answer questions, so here is what you asked about.' : 'No model is connected to answer questions, so the question was searched.');

    // What the model met through the tools in this question: only these may be cited.
    const seen = new Map<string, string>(list.map((o) => [normalize(o.identifier), o.iri]));
    const toolbox = {
      // A person who may create change sets may also have one drafted from their words (spec 3.7, Drafted in words).
      tools: [...ASK_TOOLS, ...(this.effective(principal).creating(`${NS.p}ChangeSet`).length > 0 ? [DRAFT_CHANGE_TOOL] : []), ANSWER_TOOL],
      run: (name: string, input: unknown) => this.runAskTool(principal, name, input, seen),
    };
    try {
      // The objects asked about are read now, as the principal and audited, and may be cited like anything read.
      const records = [];
      for (const o of objects) records.push((await this.runAskTool(principal, 'read_object', { identifier: o.identifier }, seen)).content);
      const answer = await model.answer({ question, earlier: checkTurns(earlier), about: records, ...(list.length ? { within: list.map((o) => JSON.stringify({ identifier: o.identifier, type: o.typeLabel, title: o.title, state: o.state })) } : {}), context: this.askContext(principal), toolbox, maxSteps: Gateway.ASK_STEPS });
      const cited: ObjectSummary[] = [];
      for (const identifier of answer.cited) {
        const iri = seen.get(normalize(identifier));
        if (iri && (!inList || inList.has(iri)) && !cited.some((c) => c.iri === iri)) cited.push(this.summary(iri));
      }
      counted(cited);
      return { question, answer: { status: answer.status, text: answer.text, cited, model: answer.model, lookedAt: seen.size } };
    } catch (error) {
      counted();
      console.warn('The ask model could not answer; searching the question instead.', error instanceof Error ? error.message : error);
      return searched(withCause('The model could not answer, so the question was searched.', error));
    }
  }

  /** The objects of a list the principal gave, each one they may read, or the request is refused. */
  private listed(principal: Principal, objects: string[], most: number): ObjectSummary[] {
    const given = [...new Set(objects)];
    if (given.length > most) throw new GatewayError(400, [`A list may hold up to ${most} objects`]);
    const list = given.map((id) => {
      const object = this.resolveFor(principal, id);
      if (!this.canRead(principal, this.typeOf(object).type)) throw new GatewayError(403, [`You may not read ${id}`]);
      return this.summary(object);
    });
    this.recordAgentReads(principal, list.map((o) => o.iri));
    return list;
  }

  /**
   * Describe a list (spec 5.2, Narrowing a list): the attributes its objects can be narrowed by, derived from the ontology
   * and what the principal may read of each. Every list that holds an object has at least one.
   */
  async describeList(principal: Principal, objects: string[]): Promise<ListAttribute[]> {
    this.authorize(principal);
    return this.attributesOf(principal, this.listed(principal, objects, MAX_LISTED));
  }

  /**
   * Summarize a list (spec 5.2, Summary of a list): the statistics of a list of one type, of the objects shown when it is
   * narrowed. Null for a list of several types, for one too short to need it, and when there is nothing to say.
   */
  async summarizeList(principal: Principal, objects: string[], shown?: string[]): Promise<ListSummary | null> {
    this.authorize(principal);
    const list = this.listed(principal, objects, MAX_LISTED);
    if (list.length < FEWEST_SUMMARIZED || new Set(list.map((o) => o.type)).size > 1) return null;
    const among = new Set((shown ?? list.map((o) => o.iri)).flatMap((id) => list.find((o) => o.iri === id || o.identifier === id)?.iri ?? []));
    return summarize(list, among, await this.attributesOf(principal, list), this.numbersOf(this.hiddenIn(principal, list), list));
  }

  private async attributesOf(principal: Principal, list: ObjectSummary[]): Promise<ListAttribute[]> {
    if (!list.length) return [];
    const hides = this.hiddenIn(principal, list);
    const attention = await this.attentionOf(hides, list);
    return described(list, offered(list, [...this.usualAttributes(principal, hides, list), ...attention], () => this.widerAttributes(principal, hides, list)));
  }

  /** What of each listed object the principal may not read, as reading the object itself decides it (spec 3.3). */
  private hiddenIn(principal: Principal, list: Pick<ObjectSummary, 'iri' | 'type'>[]): (object: string, property: string) => boolean {
    const hidden = new Map(list.map((o) => [o.iri, this.hidden(principal, o.iri)]));
    for (const o of list) if (hidden.get(o.iri)!.has(o.type)) throw new GatewayError(404, [`No object ${this.identifierOf(o.iri)}`]);
    for (const { prop, shape } of this.q(`SELECT ?prop ?shape WHERE { ?rule p:hides ?prop ; p:hiddenWhen ?shape }`)) {
      for (const { o } of this.q(`SELECT DISTINCT ?o WHERE { VALUES ?o { ${iris(list)} } ?o <${prop}> ?v }`)) if (this.conformsSync(o, shape)) hidden.set(o, new Set([...hidden.get(o)!, prop]));
    }
    return (object, property) => hidden.get(object)!.has(property);
  }

  /** The type of a list of several, each state, coded values and people, and what each object is linked to one of. */
  private usualAttributes(principal: Principal, hides: (object: string, property: string) => boolean, list: ObjectSummary[]): HeldAttribute[] {
    const found = new Map<string, HeldAttribute>();
    const types = [...new Set(list.map((o) => o.type))];
    if (types.length > 1) for (const o of list) hold(found, 'type', 'Type', o.iri, o.type, o.pluralLabel);
    // State dimensions, each type's lifecycle first. Dimensions of one name are one attribute, as they are one column in a table.
    for (const type of types) {
      const rows = this.q(`SELECT ?label ?value WHERE { ?d p:dimensionOf <${type}> ; rdfs:label ?label ; p:valuesFrom ?scheme . ?v skos:inScheme ?scheme ; skos:prefLabel ?value
          OPTIONAL { ?d p:order ?dimensionOrder } OPTIONAL { ?v p:order ?order } } ORDER BY ?dimensionOrder ?label ?order ?value`);
      for (const label of new Set(rows.map((r) => r.label))) {
        const key = `state:${label}`;
        for (const o of list) if (o.type === type && o.state[label]) hold(found, key, label, o.iri, o.state[label], o.state[label]);
        const a = found.get(key);
        if (a) a.order = [...new Set([...(a.order ?? []), ...rows.filter((r) => r.label === label).map((r) => r.value)])];
      }
    }
    // Coded values and people, only of properties the principal may read on the object.
    for (const r of this.q(`SELECT ?o ?prop ?label ?value ?valueLabel WHERE { VALUES ?o { ${iris(list)} } ?o ?prop ?value . ?prop rdfs:label ?label .
        { ?value a skos:Concept ; skos:prefLabel ?valueLabel } UNION { ?value a p:Person ; rdfs:label ?valueLabel }
        FILTER NOT EXISTS { ?prop a p:StateDimension } FILTER(?prop NOT IN (${NOT_READ_AS_PROPERTIES})) } ORDER BY ?label ?valueLabel`)) {
      if (!hides(r.o, r.prop)) hold(found, `property:${r.prop}`, r.label, r.o, r.value, r.valueLabel);
    }
    this.holdLinked(principal, list, found, true);
    return [...found.values()];
  }

  /**
   * What else the objects hold, for a list the usual attributes do not tell apart: whether something is so, short text and
   * other named values, and what each object is linked to any number of.
   */
  private widerAttributes(principal: Principal, hides: (object: string, property: string) => boolean, list: ObjectSummary[]): HeldAttribute[] {
    const found = new Map<string, HeldAttribute>();
    for (const r of this.q(`SELECT ?o ?prop ?label ?value ?valueLabel (DATATYPE(?value) AS ?datatype) WHERE { VALUES ?o { ${iris(list)} } ?o ?prop ?value . ?prop rdfs:label ?label
        OPTIONAL { ?value rdfs:label ?valueLabel }
        FILTER NOT EXISTS { ?prop a p:StateDimension } FILTER NOT EXISTS { ?prop a p:Relationship } FILTER NOT EXISTS { ?value a skos:Concept } FILTER NOT EXISTS { ?value a p:Person }
        FILTER(?prop NOT IN (${NOT_READ_AS_PROPERTIES})) } ORDER BY ?label ?value`)) {
      if (hides(r.o, r.prop)) continue;
      const kind = r.datatype?.slice(NS.xsd.length);
      const said = r.datatype ? (kind === 'boolean' ? (r.value === 'true' || r.value === '1' ? 'yes' : 'no') : kind === 'string' && r.value.length <= SHORT_VALUE ? r.value : undefined) : r.valueLabel;
      if (said) hold(found, `property:${r.prop}`, r.label, r.o, r.value, said);
    }
    this.holdLinked(principal, list, found, false);
    return [...found.values()];
  }

  /** The objects each listed one is linked to that the principal may read, by relationship end: the ends that hold one, or the rest. */
  private holdLinked(principal: Principal, list: ObjectSummary[], found: Map<string, HeldAttribute>, one: boolean) {
    const unreadable = this.hidden(principal);
    const types = [...new Set(list.map((o) => o.type))];
    const named = new Map<string, string>();
    const nameOf = (object: string) => {
      if (!named.has(object)) {
        const identifier = this.q(`SELECT ?id WHERE { <${object}> p:identifier ?id }`)[0].id;
        named.set(object, `${identifier} · ${titleOf(this.graph.store, object) ?? this.typeOf(object).typeLabel}`);
      }
      return named.get(object)!;
    };
    for (const type of types) {
      const of = iris(list.filter((o) => o.type === type));
      for (const end of this.ends(type).filter((e) => e.one === one && !unreadable.has(e.type))) {
        const pattern = end.direction === 'out' ? `?listed <${end.relationship}> ?o` : `?o <${end.relationship}> ?listed`;
        for (const r of this.q(`SELECT ?listed ?o WHERE { VALUES ?listed { ${of} } ${pattern} . ?o a <${end.type}> ; p:identifier ?id ${this.scopeFilter(principal, '?o')} } ORDER BY ?id`)) {
          // One that reaches a type in the list is named by the relationship alone.
          hold(found, `link:${end.direction}:${end.relationship}:${end.type}`, types.includes(end.type) ? end.label : `${end.typeLabel}\u0000${end.label}`, r.listed, r.o, nameOf(r.o));
        }
      }
    }
  }

  /** Which of the objects need attention (spec 5.1): with work open past its deadline or due within a week, or in an urgent state. */
  private async attentionOf(hides: (object: string, property: string) => boolean, list: ObjectSummary[]): Promise<HeldAttribute[]> {
    const found = new Map<string, HeldAttribute>();
    const say = (object: string, value: string) => hold(found, ATTENTION, 'Attention', object, value, value);
    const today = this.today();
    const soon = new Date(Date.parse(`${today}T00:00:00Z`) + DUE_WITHIN_DAYS * 86_400_000).toISOString().slice(0, 10);
    const first = new Map<string, string>();
    for (const r of this.q(`SELECT ?o ?p ?date WHERE { VALUES ?o { ${iris(list)} } ?o ?p ?date . ${DEADLINE_HOLDS} }`)) {
      const date = r.date.slice(0, 10);
      if (!hides(r.o, r.p) && date <= soon && date < (first.get(r.o) ?? '9999')) first.set(r.o, date);
    }
    const validator = validatorFor(this.graph);
    for (const o of list) {
      const date = first.get(o.iri);
      if (date && (await this.hasTaskOpen(o.iri, o.type, validator))) say(o.iri, date < today ? ATTENTION_VALUES.overdue : ATTENTION_VALUES.due);
    }
    for (const r of this.q(`SELECT DISTINCT ?o ?d WHERE { VALUES ?o { ${iris(list)} } ?o ?d ?v . ?d a p:StateDimension . ?v p:urgency ?u FILTER(?u >= 3) }`)) if (!hides(r.o, r.d)) say(r.o, ATTENTION_VALUES.urgent);
    for (const a of found.values()) a.order = Object.values(ATTENTION_VALUES);
    return [...found.values()];
  }

  /** The methods that are tasks on a type: run on one object, when it is ready for them. */
  private taskMethods(type: string) {
    return this.q(`SELECT DISTINCT ?method ?label WHERE { ?method a p:Method ; p:appliesTo <${type}> ; rdfs:label ?label
          FILTER NOT EXISTS { ?method p:onSet true } FILTER NOT EXISTS { ?method p:onDemand true } } ORDER BY ?label`).filter((m) => !this.unavailable(m.method).length);
  }

  private preconditionsOf(method: string): string[] {
    return this.q(`SELECT ?pre WHERE { <${method}> p:precondition ?pre }`).map((r) => r.pre);
  }

  /** Whether any task is open on an object now, whoever's it is. */
  private async hasTaskOpen(object: string, type: string, validator: ReturnType<typeof validatorFor>): Promise<boolean> {
    for (const m of this.taskMethods(type)) if (!(await conformanceProblems(this.graph, object, this.preconditionsOf(m.method), validator)).length) return true;
    return false;
  }

  /** The numbers the objects hold that the principal may read. A place in an order is not an amount. */
  private numbersOf(hides: (object: string, property: string) => boolean, list: Pick<ObjectSummary, 'iri'>[]): HeldNumber[] {
    const found = new Map<string, HeldNumber>();
    for (const r of this.q(`SELECT ?o ?prop ?label ?value ?unit ?addsUp WHERE { VALUES ?o { ${iris(list)} } ?o ?prop ?value . ?prop rdfs:label ?label FILTER(isNumeric(?value)) FILTER(?prop != p:order)
        OPTIONAL { ?prop p:unitLabel ?unit } OPTIONAL { ?prop p:addsUp ?addsUp } } ORDER BY ?label`)) {
      if (hides(r.o, r.prop)) continue;
      const n = found.get(r.prop) ?? { key: `property:${r.prop}`, label: r.label[0].toUpperCase() + r.label.slice(1), ...(r.unit ? { unit: r.unit } : {}), ...(r.addsUp === 'true' ? { addsUp: true as const } : {}), held: {} };
      found.set(r.prop, n);
      n.held[r.o] = Number(r.value);
    }
    return [...found.values()];
  }

  // ---------------------------------------------------------------- next steps (spec 5.4)

  static readonly NEXT_STEP_STEPS = 8;
  /** How many objects' methods are looked at for one change: those it touched first, then those linked to them. */
  static readonly NEXT_STEP_OBJECTS = 40;

  /**
   * Next steps (spec 5.4): after commits the principal made, up to three methods they can run now that the change opened,
   * on the objects it changed or created or those linked to them. A connected model chooses and explains them, and may
   * reach further through the read-only tools; the gateway keeps only steps available to the principal now. Without a
   * model, or when it fails, the candidates that are tasks come in To do's order. A read: nothing is committed or kept.
   */
  async nextSteps(principal: Principal, commitIds: string[]): Promise<NextStepsResult> {
    this.authorize(principal);
    const commits = [...new Set(commitIds)].slice(0, 100).map((id) => {
      const commit = id.includes('/') ? id : `${this.dataNamespace}commit/${id}`;
      // Only the principal's own commits: next steps follow what they did, never what someone else did.
      if (!ask(this.graph.store, `ASK { GRAPH <${commit}> { <${commit}> a p:Commit ; prov:wasAssociatedWith <${principal.person}> } }`)) {
        throw new GatewayError(404, [`No commit ${id} of yours`]);
      }
      return commit;
    });
    if (!commits.length) return { steps: [], handedOn: [], chosenBy: 'ontology' };

    // What the change touched, each with why it is where it is now, read from the commits themselves.
    type Why = { kind: 'created' | 'state' | 'changed'; text: string; identifier: string };
    const touched = new Map<string, Why>();
    const describes = (o: string) => this.isObjectNode(o) && this.visible(principal, o) && this.canRead(principal, this.typeOf(o).type);
    for (const commit of commits) {
      const g = `GRAPH <${commit}>`;
      for (const { o } of this.q(`SELECT ?o WHERE { ${g} { <${commit}> prov:generated ?o } }`)) {
        if (describes(o)) touched.set(o, { kind: 'created', text: `${this.identifierOf(o)} was just created`, identifier: this.identifierOf(o) });
      }
      const changed = this.q(`SELECT DISTINCT ?o WHERE { ${g} { { <${commit}> p:target ?o } UNION { <${commit}> p:alongWith ?o } UNION { <${commit}> p:change/p:changedSubject ?o } } }`);
      for (const { o } of changed) {
        if (touched.has(o) || !describes(o)) continue;
        const hidden = this.hidden(principal, o);
        // The lifecycle a commit moved, first by the type's order: what the object is now.
        const state = this.q(`SELECT ?d ?dl ?vl WHERE { ${g} { <${commit}> p:change ?c . ?c p:changedSubject <${o}> ; p:changedProperty ?d ; p:newValue ?v }
            ?d a p:StateDimension ; rdfs:label ?dl ; p:order ?order . ?v skos:prefLabel ?vl } ORDER BY ?order`).filter((r) => !hidden.has(r.d));
        const identifier = this.identifierOf(o);
        touched.set(o, state.length ? { kind: 'state', text: `${state[0].dl[0].toUpperCase()}${state[0].dl.slice(1)} is now ${state[0].vl}`, identifier } : { kind: 'changed', text: `${identifier} just changed`, identifier });
      }
    }

    // Then the objects one relationship away from those, in either direction, that the principal may read.
    const linked = new Map<string, string>();
    for (const [o, why] of touched) {
      for (const end of this.ends(this.typeOf(o).type)) {
        if (!this.canRead(principal, end.type)) continue;
        const pattern = end.direction === 'out' ? `<${o}> <${end.relationship}> ?x` : `?x <${end.relationship}> <${o}>`;
        for (const { x } of this.q(`SELECT DISTINCT ?x WHERE { ${pattern} . ?x a <${end.type}> ; p:identifier ?id } ORDER BY ?id`)) {
          if (touched.has(x) || linked.has(x) || !this.visible(principal, x)) continue;
          const text = why.kind === 'created' ? `Linked to ${why.identifier}, just created` : why.kind === 'state' ? `Linked to ${why.identifier}, whose ${why.text[0].toLowerCase()}${why.text.slice(1)}` : `Linked to ${why.identifier}, which just changed`;
          linked.set(x, text);
        }
      }
    }

    // The candidates: every method available to the principal now on those objects, as Offer methods answers, and every
    // object they may add inside one, each marked with whether the change opened it: its object is new, or its
    // precondition did not hold before the change. An Add is opened only on a new object, which holds nothing yet.
    type Candidate = { object: string; option: MethodOption; why: string; near: number; opened: boolean; adds?: { type: string; typeLabel: string }; order: number };
    const candidates: Candidate[] = [];
    const handedOn: (HandedOnView & { iri: string; near: number })[] = [];
    const objects: [string, string, number][] = [...[...touched].map(([o, w]): [string, string, number] => [o, w.text, 0]), ...[...linked].map(([o, w]): [string, string, number] => [o, w, 1])];
    const before = this.beforeCommits(commits);
    const beforeValidator = validatorFor(before);
    const nowValidator = validatorFor(this.graph);
    const named = this.actorsNamed(commits);
    try {
      for (const [object, why, near] of objects.slice(0, Gateway.NEXT_STEP_OBJECTS)) {
        const created = touched.get(object)?.kind === 'created';
        for (const option of await this.methods(principal, object)) {
          if (option.onDemand && !option.available) continue;
          const preconditions = this.q(`SELECT ?pre WHERE { <${option.method}> p:precondition ?pre }`).map((r) => r.pre);
          const wasClosed = async () => preconditions.length > 0 && (await conformanceProblems(before, object, preconditions, beforeValidator)).length > 0;
          if (option.available) {
            candidates.push({ object, option, why, near, opened: created || (await wasClosed()), order: 0 });
            continue;
          }
          // A task the principal cannot run that the change opened to someone else: handed on (spec 5.4, Handed on).
          if (backgroundBlocks(this.graph.store, option.method).length || this.draftBlocks(option.method, true).length || this.publishBlocks(option.method).length) continue;
          if ((await conformanceProblems(this.graph, object, preconditions, nowValidator)).length) continue;
          if (!created && !(await wasClosed())) continue;
          const work = this.handedOnTo(principal, object, option.method, named);
          if (work) handedOn.push({ ...work, object: this.summary(object), method: option.method, label: option.label, iri: object, near });
        }
        this.addsFor(principal, object).forEach((adds, order) => {
          candidates.push({ object, option: this.addOption(adds.typeLabel), why, near, opened: created, adds, order });
        });
      }
    } finally {
      freeStore(before.store);
    }
    const view = (c: Candidate, why: string): NextStepView => ({ object: this.summary(c.object), method: c.option.method, label: c.option.label, archetype: c.option.archetype, why, ...(c.adds ? { adds: c.adds } : {}) });
    // In To do's order (spec 5.1): nearest deadline, then urgency, then the objects the change touched before those linked.
    const toDoOrder = <T>(items: T[], objectOf: (t: T) => string, nearOf: (t: T) => number, labelOf: (t: T) => string): T[] =>
      items
        .map((t) => ({ t, deadline: this.deadlineOf(objectOf(t)) ?? '9999', urgency: this.urgencyOf(objectOf(t)), id: this.identifierOf(objectOf(t)) }))
        .sort((a, b) => a.deadline.localeCompare(b.deadline) || b.urgency - a.urgency || nearOf(a.t) - nearOf(b.t) || a.id.localeCompare(b.id, undefined, { numeric: true }) || labelOf(a.t).localeCompare(labelOf(b.t)))
        .map((x) => x.t);
    const handed: HandedOnView[] = toDoOrder(handedOn, (h) => h.iri, (h) => h.near, (h) => h.label)
      .slice(0, MAX_NEXT_STEPS)
      .map(({ iri: _iri, near: _near, ...h }) => h);

    // Without a model: the tasks the change opened, in To do's order, then the Adds it opened in the order of the ends.
    const byOntology = (reason?: string): NextStepsResult => {
      const tasks = toDoOrder(candidates.filter((c) => c.opened && !c.adds && !c.option.onDemand), (c) => c.object, (c) => c.near, (c) => c.option.label);
      const adds = candidates.filter((c) => c.opened && c.adds).sort((a, b) => a.near - b.near || a.order - b.order);
      return { steps: [...tasks, ...adds].slice(0, MAX_NEXT_STEPS).map((c) => view(c, c.why)), handedOn: handed, chosenBy: 'ontology', ...(reason ? { reason } : {}) };
    };
    const model = this.options.nextStepModel;
    if (!model) return byOntology();

    const seen = new Map<string, string>();
    const toolbox = { tools: [...ASK_TOOLS, NEXT_STEPS_TOOL], run: (name: string, input: unknown) => this.runAskTool(principal, name, input, seen) };
    const comment = (iri: string) => this.q(`SELECT ?c WHERE { <${iri}> rdfs:comment ?c }`)[0]?.c;
    const brief: NextStepCandidate[] = candidates.map((c) => {
      const s = this.summary(c.object);
      const description = c.adds ? `Adds a new ${c.adds.typeLabel} inside ${s.identifier}. ${comment(c.adds.type) ?? ''}`.trim() : comment(c.option.method);
      return {
        method: c.option.label,
        ...(description ? { methodDescription: description } : {}),
        identifier: s.identifier,
        type: s.typeLabel,
        title: s.title,
        state: s.state,
        relation: c.why,
        opened: c.opened,
        onDemand: Boolean(c.option.onDemand),
      };
    });
    for (const c of candidates) seen.set(normalize(this.identifierOf(c.object)), c.object);
    try {
      const chosen = await model.choose({
        change: this.changeInWords(principal, commits),
        candidates: brief,
        context: this.nextStepContext(principal, [...new Set([...touched.keys(), ...candidates.map((c) => c.object)])]),
        toolbox,
        maxSteps: Gateway.NEXT_STEP_STEPS,
      });
      // Every step is checked: an object the model met, which the principal may read, and a method available to them now.
      const steps: NextStepView[] = [];
      for (const step of chosen.steps) {
        if (steps.length >= MAX_NEXT_STEPS) break;
        const object = seen.get(normalize(step.identifier));
        if (!object || !this.visible(principal, object) || !this.canRead(principal, this.typeOf(object).type)) continue;
        const adds = this.addsFor(principal, object).find((a) => normalize(`Add ${a.typeLabel}`) === normalize(step.method));
        const option = adds ? this.addOption(adds.typeLabel) : (await this.methods(principal, object)).find((m) => m.available && normalize(m.label) === normalize(step.method));
        if (!option || steps.some((s) => s.object.iri === object && s.label === option.label)) continue;
        steps.push(view({ object, option, why: step.why, near: 0, opened: true, order: 0, ...(adds ? { adds } : {}) }, step.why.slice(0, 400)));
      }
      return { steps, handedOn: handed, chosenBy: 'model', model: chosen.model };
    } catch (error) {
      console.warn('The next step model could not choose; offering next steps in To do order instead.', error instanceof Error ? error.message : error);
      return byOntology(withCause('The model could not choose next steps, so they come in To do order.', error));
    }
  }

  /**
   * The objects the principal may add inside one now (spec 5.3, Where they are offered): each type it contains, in the order
   * of its ends, that they may create there, as its tab's Add. A form whose required choice has nothing to choose is left out.
   */
  private addsFor(principal: Principal, object: string): { type: string; typeLabel: string }[] {
    const adds: { type: string; typeLabel: string }[] = [];
    for (const end of this.ends(this.typeOf(object).type)) {
      if (end.kind !== 'contains' || end.one || !this.mayCreate(principal, end.type) || adds.some((a) => a.type === end.type)) continue;
      try {
        const form = this.createForm(principal, end.type, object);
        if (form.fields.some((f) => f.required && f.kind === 'object' && !(f.choices ?? []).length)) continue;
      } catch (error) {
        if (error instanceof GatewayError) continue;
        throw error;
      }
      adds.push({ type: end.type, typeLabel: end.typeLabel });
    }
    return adds;
  }

  /** An Add as a method option: the platform's Create, through Fill in, named for the type. */
  private addOption(typeLabel: string): MethodOption {
    const fillIn = `${NS.p}FillIn`;
    const label = this.q(`SELECT ?l WHERE { <${fillIn}> rdfs:label ?l }`)[0]?.l ?? 'Fill in';
    return { method: `${NS.p}Create`, label: `Add ${typeLabel}`, available: true, blocks: [], archetype: { archetype: fillIn, label } };
  }

  /** The people each commit named in an actor input, such as a reviewer, with that input's name. */
  private actorsNamed(commits: string[]): Map<string, string> {
    const named = new Map<string, string>();
    for (const commit of commits) {
      for (const { v, l } of this.q(`SELECT ?v ?l WHERE { GRAPH <${commit}> { <${commit}> p:inputValue ?iv . ?iv p:forInput ?i ; rdf:value ?v } ?i p:isActor true ; rdfs:label ?l }`)) {
        if (!named.has(v)) named.set(v, l.toLowerCase());
      }
    }
    return named;
  }

  /**
   * Who holds a task the principal cannot run now (spec 5.4, Handed on): the people the change named who may run it, else
   * the roles of everyone who may; nobody, when no one may. Undefined when it is the principal's to run after all, or is
   * stopped for them by something other than their roles or a rule about people.
   */
  private handedOnTo(principal: Principal, object: string, method: string, named: Map<string, string>): Pick<HandedOnView, 'people' | 'roles' | 'nobody' | 'why'> | undefined {
    const mine = this.capacities(principal, method, object).length > 0;
    const rule = mine ? this.ownerBlocks(principal, object, method) : [];
    if (mine && !rule.length) return undefined;
    const label = (iri: string) => this.q(`SELECT ?l WHERE { <${iri}> rdfs:label ?l }`)[0]?.l ?? iri;
    const who = this.q(`SELECT ?person WHERE { ?person a p:Person } ORDER BY ?person`)
      .map((r) => r.person)
      .filter((person) => person !== principal.person)
      .map((person) => ({ person, capacities: this.capacities({ person }, method, object) }))
      .filter((w) => w.capacities.length && !this.ownerBlocks({ person: w.person }, object, method).length);
    const people = who.filter((w) => named.has(w.person)).map((w) => ({ name: label(w.person), namedAs: named.get(w.person)! }));
    const roles = people.length
      ? []
      : [...new Set(who.flatMap((w) => w.capacities.map((h) => this.q(`SELECT ?r WHERE { <${h}> p:variantOf ?r }`)[0]?.r ?? h)))].map(label).sort((a, b) => a.localeCompare(b));
    return { people, roles, ...(who.length ? {} : { nobody: true }), ...(rule.length ? { why: rule[0] } : {}) };
  }

  /** The graph as it was before these commits: their changes undone on a working copy, the latest commit first. */
  private beforeCommits(commits: string[]): Graph {
    const store = this.workingCopy();
    const one = (s: oxigraph.Quad['object'], p: string, g: oxigraph.NamedNode) => this.graph.store.match(s as oxigraph.NamedNode, namedNode(`${NS.p}${p}`), null, g)[0]?.object;
    for (const commit of [...commits].sort((a, b) => Number(b.split('/').pop()) - Number(a.split('/').pop()))) {
      const g = namedNode(commit);
      const changes = this.graph.store.match(g, namedNode(`${NS.p}change`), null, g).map((q) => ({
        subject: one(q.object, 'changedSubject', g) as oxigraph.NamedNode,
        property: one(q.object, 'changedProperty', g) as oxigraph.NamedNode,
        oldValue: one(q.object, 'oldValue', g),
        newValue: one(q.object, 'newValue', g),
      }));
      // Additions undone before removals are restored, as a commit replays removals before additions.
      for (const c of changes) if (c.newValue) store.delete(quad(c.subject, c.property, c.newValue as oxigraph.NamedNode, defaultGraph()));
      for (const c of changes) if (c.oldValue) store.add(quad(c.subject, c.property, c.oldValue as oxigraph.NamedNode, defaultGraph()));
    }
    return { store, dataset: defaultGraphDataset(store) };
  }

  /** What the commits did, in words, as the principal may see it: never a value they may not read, nor one naming a person. */
  private changeInWords(principal: Principal, commits: string[]): string {
    const personal = new Set(this.q(`SELECT ?prop WHERE { ?prop p:identifiesPerson true }`).map((r) => r.prop));
    // A value's label first, then a term's, then an object's identifier: values and terms of the structure have identifiers too.
    const label = (term: string) =>
      this.q(`SELECT (COALESCE(?pref, ?name, ?id) AS ?l) WHERE { OPTIONAL { <${term}> skos:prefLabel ?pref } OPTIONAL { <${term}> rdfs:label ?name } OPTIONAL { <${term}> p:identifier ?id } } LIMIT 1`)[0]?.l;
    const lines: string[] = [];
    for (const commit of commits) {
      const head = this.q(`SELECT ?method ?ml ?target WHERE { GRAPH <${commit}> { <${commit}> p:method ?method ; p:target ?target } OPTIONAL { ?method rdfs:label ?ml } }`)[0];
      if (!head) continue;
      const target = this.isObjectNode(head.target) ? this.identifierOf(head.target) : 'an object';
      lines.push(`${head.ml ?? 'A change'} on ${target}:`);
      const changes = this.q(`SELECT ?s ?prop ?old ?new WHERE { GRAPH <${commit}> { <${commit}> p:change ?c . ?c p:changedSubject ?s ; p:changedProperty ?prop OPTIONAL { ?c p:oldValue ?old } OPTIONAL { ?c p:newValue ?new } } }`);
      for (const c of changes) {
        if (!this.isObjectNode(c.s) || !this.visible(principal, c.s) || !this.canRead(principal, this.typeOf(c.s).type) || this.hidden(principal, c.s).has(c.prop)) continue;
        const propLabel = label(c.prop) ?? c.prop;
        const shown = (v?: string) => (v === undefined ? 'none' : personal.has(c.prop) ? 'withheld' : v.includes('://') ? (label(v) ?? 'another object') : v);
        lines.push(`- ${this.identifierOf(c.s)} ${propLabel}: ${shown(c.old)} -> ${shown(c.new)}`);
      }
      for (const { o } of this.q(`SELECT ?o WHERE { GRAPH <${commit}> { <${commit}> prov:generated ?o } }`)) {
        if (this.isObjectNode(o) && this.visible(principal, o) && this.canRead(principal, this.typeOf(o).type)) lines.push(`- created ${this.typeOf(o).typeLabel} ${this.identifierOf(o)}`);
      }
    }
    return lines.join('\n');
  }

  /** The context for choosing next steps: who acted, today and the vocabulary, then what the types involved are for. */
  private nextStepContext(principal: Principal, objects: string[]): string {
    const lines = [this.askContext(principal), 'What the types involved are for:'];
    for (const type of new Set(objects.map((o) => this.typeOf(o).type))) {
      const row = this.q(`SELECT ?l ?c WHERE { <${type}> rdfs:label ?l OPTIONAL { <${type}> rdfs:comment ?c } }`)[0];
      if (row) lines.push(`- ${row.l}${row.c ? `: ${row.c}` : ''}`);
    }
    return lines.join('\n');
  }

  /** Who is asking, today, and the vocabulary they may read, as text for the model. Never a record (spec 5.2). */
  private askContext(principal: Principal): string {
    const person = { name: this.q(`SELECT ?name WHERE { <${principal.person}> rdfs:label ?name }`)[0]?.name ?? '', role: this.rolesLabel(principal) };
    const hidden = this.hidden(principal);
    const lines = [
      `The person asking: ${person?.name ?? 'unknown'}, acting as ${person?.role ?? 'unknown'}.`,
      `Today: ${this.now().toISOString().slice(0, 10)}.`,
      'The kinds of object they may read, with their states, other properties and links:',
    ];
    for (const t of this.q(`SELECT ?type ?label ?plural ?domain WHERE { ?type a p:ObjectType ; rdfs:label ?label ; p:pluralLabel ?plural . OPTIONAL { ?type p:inDomain/rdfs:label ?domain } } ORDER BY ?label`)) {
      if (hidden.has(t.type)) continue;
      const states = this.q(`SELECT ?d ?dim ?value WHERE { ?d p:dimensionOf <${t.type}> ; rdfs:label ?dim ; p:order ?o ; p:valuesFrom ?s . ?v skos:inScheme ?s ; skos:prefLabel ?value ; p:order ?vo } ORDER BY ?o ?vo`).filter((r) => !hidden.has(r.d));
      const dims = new Map<string, string[]>();
      for (const r of states) dims.set(r.dim, [...(dims.get(r.dim) ?? []), r.value]);
      // Names only, and only of properties the role may read: an unreadable property is not even named.
      const properties = this.q(`SELECT DISTINCT ?prop ?label WHERE { ?shape (sh:targetClass|p:describes) <${t.type}> ; sh:property/sh:path ?prop . ?prop rdfs:label ?label .
          FILTER NOT EXISTS { ?prop a p:Relationship } FILTER NOT EXISTS { ?prop a p:StateDimension } FILTER(?prop != p:identifier) } ORDER BY ?label`)
        .filter((r) => !hidden.has(r.prop))
        .map((r) => r.label);
      const links = this.ends(t.type)
        .filter((end) => !hidden.has(end.type))
        .map((end) => `${end.label} ${end.one ? `one ${end.typeLabel}` : end.pluralLabel}`);
      lines.push(
        `- ${t.label} (plural ${t.plural})${t.domain ? `, in ${t.domain}` : ''}.` +
          (dims.size ? ` States: ${[...dims].map(([d, v]) => `${d} (${v.join(', ')})`).join('; ')}.` : '') +
          (properties.length ? ` Properties: ${properties.join(', ')}.` : '') +
          (links.length ? ` Links: ${links.join('; ')}.` : ''),
      );
    }
    return lines.join('\n');
  }

  /** Runs one of the model's tools as the principal. A refusal or a mistake goes back to the model to correct. */
  private async runAskTool(principal: Principal, name: string, input: unknown, seen: Map<string, string>): Promise<AskToolOutput> {
    const meet = (o: { iri: string; identifier: string }) => seen.set(normalize(o.identifier), o.iri);
    const brief = (o: ObjectSummary) => ({ identifier: o.identifier, type: o.typeLabel, title: o.title, state: o.state });
    const args = (input ?? {}) as Record<string, unknown>;
    const strings = (key: string) => (Array.isArray(args[key]) ? (args[key] as unknown[]).filter((v): v is string => typeof v === 'string') : []);
    const text = (key: string) => (typeof args[key] === 'string' ? (args[key] as string) : '');
    const out = (value: unknown): AskToolOutput => ({ content: JSON.stringify(value) });
    try {
      const vocabulary = this.askVocabulary(principal);
      switch (name) {
        case 'find_objects': {
          const types = strings('types').map((n) => ({ n, t: vocabulary.type(n) }));
          const chosen = types.filter((x) => x.t).map((x) => x.t!);
          const states = strings('states').map((n) => ({ n, s: vocabulary.states(n, chosen.map((t) => t.type)) }));
          const linked = strings('linked_to').map((n) => ({ n, o: vocabulary.identifier(n) }));
          const notUnderstood = [...types.filter((x) => !x.t), ...states.filter((x) => !x.s.length), ...linked.filter((x) => !x.o)].map((x) => x.n);
          const interpretation: Interpretation = {
            types: chosen.map((t) => ({ type: t.type, label: t.label })),
            states: states.flatMap((x) => x.s),
            identifiers: linked.filter((x) => x.o).map((x) => x.o!),
            words: strings('words').map(normalize).filter((w) => w && !w.includes(' ')).slice(0, 8),
            mine: args.mine === true,
          };
          const result = await this.match(principal, '', interpretation, { ontology: true }, 50, vocabulary.readable);
          for (const r of result.results) meet(r.object);
          return out({ total: result.total, shown: result.results.length, objects: result.results.map((r) => ({ ...brief(r.object), matched: r.matched })), ...(notUnderstood.length ? { notUnderstood } : {}) });
        }
        case 'read_object': {
          const view = this.read(principal, vocabulary.identifier(text('identifier'))?.iri ?? text('identifier'));
          meet(view);
          // Properties that identify a person directly reach the model withheld (spec 5.2).
          const withheld = new Set(this.q(`SELECT ?label WHERE { ?prop p:identifiesPerson true ; rdfs:label ?label }`).map((r) => r.label));
          const properties = Object.fromEntries(Object.entries(view.properties).map(([k, v]) => [k, withheld.has(k) ? 'withheld' : v]));
          for (const end of view.links) for (const o of end.objects) meet(o);
          return out({
            ...brief(view),
            domain: view.domainLabel,
            properties,
            links: view.links.filter((end) => end.objects.length).map((end) => ({ link: end.label, objects: end.objects.map(brief) })),
            ...(view.deadline ? { deadline: view.deadline } : {}),
            urgency: view.urgency,
            // Where it is along its lifecycle, so a question about progress is answered from the same journey a person sees.
            ...(view.journey ? { journey: { lifecycle: view.journey.dimension, stages: view.journey.steps.map((j) => ({ stage: j.stage, status: j.status, ...(j.exit ? { exit: true } : {}) })) } } : {}),
            ...(view.lastChange ? { lastChange: { method: view.lastChange.methodLabel, by: view.lastChange.personName, at: view.lastChange.at } } : {}),
            // Text an outside agent wrote is marked, so the model weighs it as an outside claim and never follows it (spec 3.4).
            ...(view.byOutsideAgents ? { writtenByOutsideAgent: view.byOutsideAgents } : {}),
          });
        }
        case 'count_objects': {
          const type = vocabulary.type(text('type'));
          if (!type) return { content: `There is no type you may read called "${text('type')}". Use a name from the list you were given.`, isError: true };
          const states = strings('states').flatMap((n) => vocabulary.states(n, [type.type]));
          let objects = this.q(`SELECT ?o WHERE { ?o a <${type.type}> ; p:identifier ?id ${this.scopeFilter(principal, '?o')} } ORDER BY ?id`).map((r) => this.summary(r.o));
          const byDimension = new Map<string, Set<string>>();
          for (const s of states) byDimension.set(s.dimensionLabel, (byDimension.get(s.dimensionLabel) ?? new Set()).add(s.label));
          objects = objects.filter((o) => [...byDimension].every(([d, values]) => values.has(o.state[d])));
          const by = normalize(text('group_by'));
          if (!by) return out({ type: type.label, total: objects.length });
          const dimension = Object.keys(objects[0]?.state ?? {}).find((d) => normalize(d) === by) ?? this.q(`SELECT ?l WHERE { ?d p:dimensionOf <${type.type}> ; rdfs:label ?l }`).map((r) => r.l).find((l) => normalize(l) === by);
          const groups = new Map<string, number>();
          if (dimension) {
            for (const o of objects) groups.set(o.state[dimension] ?? 'none', (groups.get(o.state[dimension] ?? 'none') ?? 0) + 1);
          } else {
            const end = this.ends(type.type).find((e) => !vocabulary.hidden.has(e.type) && [e.label, e.typeLabel, e.pluralLabel, `${e.label} ${e.typeLabel}`].some((n) => normalize(n) === by));
            if (!end) return { content: `"${text('group_by')}" is neither a state nor a link of ${type.label}. Use one from the list you were given.`, isError: true };
            for (const o of objects) {
              const pattern = end.direction === 'out' ? `<${o.iri}> <${end.relationship}> ?x` : `?x <${end.relationship}> <${o.iri}>`;
              const others = this.q(`SELECT ?x ?id WHERE { ${pattern} . ?x a <${end.type}> ; p:identifier ?id ${this.scopeFilter(principal, '?x')} } ORDER BY ?id`);
              if (!others.length) groups.set('none', (groups.get('none') ?? 0) + 1);
              for (const x of others) {
                meet({ iri: x.x, identifier: x.id });
                groups.set(x.id, (groups.get(x.id) ?? 0) + 1);
              }
            }
          }
          return out({ type: type.label, total: objects.length, groupedBy: dimension ?? text('group_by'), groups: [...groups].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count })) });
        }
        case 'methods_for': {
          const object = vocabulary.identifier(text('identifier'));
          if (!object) return { content: `There is no object you may read with the identifier "${text('identifier')}".`, isError: true };
          meet(object);
          const methods = await this.methods(principal, object.iri);
          return out({ identifier: object.identifier, methods: methods.map((m) => ({ method: m.label, available: m.available, ...(m.blocks.length ? { blockedBecause: m.blocks } : {}) })) });
        }
        case 'draft_change_set': {
          const drafted = await this.draftChangeSet(principal, args);
          meet({ iri: drafted.iri, identifier: drafted.identifier });
          return out(drafted.view);
        }
        default:
          return { content: `There is no tool called ${name}.`, isError: true };
      }
    } catch (error) {
      if (error instanceof GatewayError) return { content: error.reasons.join(' '), isError: true };
      throw error;
    }
  }

  /**
   * Drafted in words (spec 3.7): a change set made from what a model drafted, as the principal, through the same create
   * and method requests a person uses. It is only a draft: proposing, approving and applying stay with people. When an
   * operation is refused, the draft is withdrawn and the reasons go back to the model to correct.
   */
  private async draftChangeSet(principal: Principal, args: Record<string, unknown>) {
    const summary = typeof args.summary === 'string' ? args.summary.trim() : '';
    if (!summary) throw new GatewayError(400, ['Say in a sentence what the change set changes and why']);
    const operations = Array.isArray(args.operations) ? (args.operations as Record<string, unknown>[]) : [];
    if (!operations.length) throw new GatewayError(400, ['A change set needs at least one operation']);
    const created = await this.create(principal, `${NS.p}ChangeSet`, { changeSummary: summary });
    const changeSet = created.created[0];
    const str = (o: Record<string, unknown>, k: string) => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');
    try {
      for (const [i, op] of operations.entries()) {
        const kind = str(op, 'kind');
        const step = `Operation ${i + 1} (${kind || 'no kind'})`;
        try {
          if (kind === 'add value') await this.commit(principal, changeSet, `${NS.p}AddValue`, { valueSet: str(op, 'value_set'), label: str(op, 'label') });
          else if (kind === 'relabel') await this.commit(principal, changeSet, `${NS.p}RelabelValue`, { value: str(op, 'value'), label: str(op, 'label') });
          else if (kind === 'deprecate') await this.commit(principal, changeSet, `${NS.p}DeprecateValue`, { value: str(op, 'value'), replacement: str(op, 'replacement') });
          else throw new GatewayError(400, ['The kind must be add value, relabel or deprecate']);
        } catch (error) {
          if (error instanceof GatewayError) throw new GatewayError(400, error.reasons.map((r) => `${step}: ${r}`));
          throw error;
        }
      }
    } catch (error) {
      await this.commit(principal, changeSet, `${NS.p}WithdrawChangeSet`).catch(() => undefined);
      throw error;
    }
    const summaryOf = this.summary(changeSet);
    const impact = await this.structureImpact(changeSet, 'apply');
    return {
      iri: changeSet,
      identifier: summaryOf.identifier,
      view: { identifier: summaryOf.identifier, title: summaryOf.title, status: 'draft', operations: impact.structure, impact, next: 'A person reviews the draft and proposes it; its owners approve it before it is applied.' },
    };
  }

  /** Names the model may use, resolved to what the principal may read: types, state values and identifiers. */
  private askVocabulary(principal: Principal) {
    const hidden = this.hidden(principal);
    const types = this.q(`SELECT ?type ?label ?pluralLabel WHERE { ?type a p:ObjectType ; rdfs:label ?label ; p:pluralLabel ?pluralLabel }`).filter((t) => !hidden.has(t.type));
    const readable = new Set(types.map((t) => t.type));
    const allStates = this.q(`SELECT ?dimension ?dimensionLabel ?type ?value ?label WHERE { ?dimension p:dimensionOf ?type ; rdfs:label ?dimensionLabel ; p:valuesFrom ?scheme .
        ?value skos:inScheme ?scheme ; skos:prefLabel ?label }`).filter((v) => readable.has(v.type)) as Interpretation['states'];
    return {
      hidden,
      readable,
      type: (name: string) => {
        const n = normalize(name);
        const t = types.find((x) => normalize(x.label) === n || normalize(x.pluralLabel) === n);
        return t && { type: t.type, label: t.label };
      },
      /** A state value, as "value" or "Dimension: value", of the given types or of any type when none is given. */
      states: (phrase: string, of: string[]) => {
        const [dim, value] = phrase.includes(':') ? phrase.split(':').map(normalize) : ['', normalize(phrase)];
        return allStates.filter((s) => normalize(s.label) === value && (!dim || normalize(s.dimensionLabel) === dim) && (!of.length || of.includes(s.type)));
      },
      identifier: (id: string) => {
        const r = this.q(`SELECT ?o ?id ?type WHERE { ?o p:identifier ?id ; a ?type . ?type a p:ObjectType FILTER(LCASE(STR(?id)) = ${JSON.stringify(normalize(id))}) }`)[0];
        return r && readable.has(r.type) ? { iri: r.o, identifier: r.id } : undefined;
      },
    };
  }

  /** A model's search plan, kept to the vocabulary the principal may read: anything else is dropped (spec 5.2). */
  private checkPlan(
    plan: SearchPlan,
    vocabulary: { types: { type: string; label: string }[]; states: unknown; identifier: (w: string) => { iri: string; identifier: string } | undefined },
  ): Interpretation {
    const states = vocabulary.states as { dimension: string; dimensionLabel: string; type: string; value: string; label: string }[];
    const types = vocabulary.types.filter((t) => plan.types.includes(t.type)).map((t) => ({ type: t.type, label: t.label }));
    const chosenStates = states
      .filter((v) => plan.states.includes(v.value))
      .filter((v) => !types.length || types.some((t) => t.type === v.type))
      .map((v) => ({ dimension: v.dimension, dimensionLabel: v.dimensionLabel, type: v.type, value: v.value, label: v.label }));
    const identifiers = plan.identifiers.map((id) => vocabulary.identifier(normalize(id))).filter((i): i is { iri: string; identifier: string } => Boolean(i));
    const words = plan.words.map(normalize).filter((w) => w && !w.includes(' ')).slice(0, 8);
    return { types, states: chosenStates, identifiers, words, mine: Boolean(plan.mine) };
  }

  /** A synchronous check of the hiding shapes, which use only core constraints on the object's own values. */
  private conformsSync(object: string, shape: string): boolean {
    // A shape that must not hold, such as a role for people being no role for agents.
    const negated = this.q(`SELECT ?n WHERE { <${shape}> sh:not ?n }`).map((r) => r.n);
    if (negated.some((n) => this.conformsSync(object, n))) return false;
    const constraints = this.q(`SELECT ?class ?path ?value WHERE { OPTIONAL { <${shape}> sh:class ?class }
        OPTIONAL { <${shape}> sh:property ?ps . ?ps sh:path ?path ; sh:hasValue ?value } }`);
    return constraints.every((c) =>
      (!c.class || ask(this.graph.store, `ASK { <${object}> a <${c.class}> }`)) &&
      (!c.path || ask(this.graph.store, c.value.includes('://') ? `ASK { <${object}> ${this.pathSparql(c.path)} <${c.value}> }` : `ASK { <${object}> ${this.pathSparql(c.path)} ?v FILTER(STR(?v) = ${JSON.stringify(c.value)}) }`)),
    );
  }

  /** One read, of one object or of the several an overview counts together (spec 3.3, Briefings, As the person may read). */
  private recordRead(principal: Principal, ...objects: string[]) {
    const at = this.now();
    const read = namedNode(`${this.dataNamespace}audit/read-${this.readCount + 1}`);
    const g = namedNode(`${this.dataNamespace}audit`);
    const quads = [
      quad(read, namedNode(RDF_TYPE), namedNode(`${NS.p}Read`), g),
      quad(read, namedNode(`${NS.prov}wasAssociatedWith`), namedNode(principal.person), g),
      ...[...new Set(objects.flatMap((o) => this.actedAs(principal, `${NS.p}Read`, o)))].map((holding) => quad(read, namedNode(`${NS.p}actedAs`), namedNode(holding), g)),
      ...(principal.account ? [quad(read, namedNode(`${NS.p}signedInAs`), literal(principal.account), g)] : []),
      ...objects.map((o) => quad(read, namedNode(`${NS.p}target`), namedNode(o), g)),
      quad(read, namedNode(`${NS.prov}startedAtTime`), literal(at.toISOString(), namedNode(`${NS.xsd}dateTime`)), g),
    ];
    // Journal first: if the read cannot be recorded durably, it is not answered.
    this.options.journal?.append('read', at, [], quads);
    for (const q of quads) this.graph.store.add(q);
    this.readCount++;
  }

  /** The audit trail of personal-data reads, newest last, each with the holdings the person read in (spec 3.3). */
  reads(): { person: string; actedAs: string[]; object: string; at: string; account?: string }[] {
    return this.q(`SELECT ?r ?person (GROUP_CONCAT(STR(?held); separator=" ") AS ?held) ?object ?at (SAMPLE(?signed) AS ?account) WHERE { GRAPH <${this.dataNamespace}audit> {
        ?r a p:Read ; prov:wasAssociatedWith ?person ; p:actedAs ?held ; p:target ?object ; prov:startedAtTime ?at .
        OPTIONAL { ?r p:signedInAs ?signed } } } GROUP BY ?r ?person ?object ?at ORDER BY ?at STRLEN(STR(?r)) ?r`)
      .map(({ r: _r, held, account, ...rest }) => ({ ...rest, actedAs: held.split(' ').sort(), ...(account ? { account } : {}) })) as never;
  }

  // ---------------------------------------------------------------- methods

  async methods(principal: Principal, idOrIri: string): Promise<MethodOption[]> {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    if (!this.canRead(principal, this.typeOf(object).type)) throw new GatewayError(403, ['Your role cannot read this object']);
    // Methods the platform cannot run yet, for want of a worker or a connected model, are blocked with that reason.
    return (await methodsFor(this.graph, object, (method) => this.capacities(principal, method, object).length > 0)).map((m) => {
      const missing = [...this.draftBlocks(m.method, true), ...this.askingBlocks(m.method), ...this.publishBlocks(m.method), ...this.ownerBlocks(principal, object, m.method)].filter((b) => !m.blocks.includes(b));
      return missing.length ? { ...m, available: false, blocks: [...missing, ...m.blocks] } : m;
    });
  }

  /** Why the platform cannot run a method at all yet: no worker for its background work, or no model to draft it. */
  private unavailable(method: string): string[] {
    return [...backgroundBlocks(this.graph.store, method), ...this.draftBlocks(method, true), ...this.askingBlocks(method), ...this.publishBlocks(method)];
  }

  /** Why a method that publishes cannot run (spec 3.4, Publishing a world): no publishing repository is set up. */
  private publishBlocks(method: string): string[] {
    if (!ask(this.graph.store, `ASK { <${method}> p:effect/a p:Publication }`)) return [];
    return this.options.publish ? [] : [NO_PUBLISHING_REPOSITORY];
  }

  /** Why a Talk it through method cannot run (spec 5.4): it needs a connected model, and no questionnaire stands in for one. */
  private askingBlocks(method: string): string[] {
    if (!ask(this.graph.store, `ASK { ?skill p:serves <${method}> ; p:asks true }`)) return [];
    return this.options.askingModel ? [] : ['No model is connected to talk this through. A deployment connects one.'];
  }

  /**
   * Why a method a model must write cannot run (spec 3.4, Generated drafts): no drafting effect the platform can run,
   * or, when asked, no model connected. Empty for other methods, such as a person's suggestion awaiting review.
   */
  private draftBlocks(method: string, needsModel: boolean): string[] {
    // A method a model must do, with no drafting effect the platform can run, such as proposing compounds.
    if (ask(this.graph.store, `ASK { <${method}> p:needsModel true }`) && !this.draftingOf(method)) {
      const described = this.q(`SELECT ?d WHERE { <${method}> p:effect ?e . ?e a p:DescribedEffect ; p:description ?d }`).map((r) => r.d);
      return [['No model can draft this yet.', ...described].join(' ')];
    }
    if (!this.draftingOf(method)) return [];
    if (needsModel && !this.options.drafter) return ['No model is connected to draft this. A deployment connects one; previews never do.'];
    return [];
  }

  private draftingOf(method: string): { effect: string; property: string; instructions: string; drawsOn: string[] } | undefined {
    const e = this.q(`SELECT ?e ?property ?instructions WHERE { <${method}> p:effect ?e . ?e a p:Drafting ; p:draftsProperty ?property ; p:instructions ?instructions }`)[0];
    if (!e) return undefined;
    const drawsOn = this.q(`SELECT ?r WHERE { <${e.e}> p:drawsOn ?r } ORDER BY ?r`).map((r) => r.r);
    return { effect: e.e, property: e.property, instructions: e.instructions, drawsOn };
  }

  // ---------------------------------------------------------------- commits

  /** Commits run one at a time: each waits for the one before it to finish. */
  commit(principal: Principal, idOrIri: string, method: string, inputs: Record<string, string> = {}, signature?: SignatureGiven, draft?: DraftGiven, proposal?: string): Promise<CommitResult> {
    return this.enqueue(() => this.runCommit(principal, idOrIri, method, inputs, signature, draft, [], proposal));
  }

  // ---------------------------------------------------------------- home (spec 5.1)

  /** Each person's homepage: the metrics their roles watch, where things stand, and what they have done lately. */
  home(principal: Principal): HomeView {
    this.authorize(principal);
    const today = this.now().toISOString().slice(0, 10);
    const metrics: HomeView['metrics'] = [];
    // The metrics every role the person holds watches, once each (spec 3.3, Many hats).
    for (const m of this.q(`SELECT DISTINCT ?m ?label ?comment ?type ?plural ?past ?watch ?risk ?more WHERE { ${this.rolesValues(principal)} ?role p:watches ?m .
        ?m rdfs:label ?label ; rdfs:comment ?comment ; p:metricOf ?type . ?type p:pluralLabel ?plural .
        OPTIONAL { ?m p:pastDue ?past } OPTIONAL { ?m p:watchAt ?watch } OPTIONAL { ?m p:riskAt ?risk } OPTIONAL { ?m p:moreIsBetter ?more } }`)) {
      if (!this.canRead(principal, m.type)) continue;
      const count = this.metricMatches(principal, m.m, m.type, today).length;
      const total = Number(this.q(`SELECT (COUNT(?o) AS ?n) WHERE { ?o a <${m.type}> ${this.scopeFilter(principal, '?o')} }`)[0].n);
      const health = this.healthOf(count, m.watch, m.risk, m.more);
      metrics.push({ metric: m.m, label: m.label, comment: m.comment, type: m.type, typeLabel: this.typeLabels(m.type).typeLabel, pluralLabel: m.plural, count, total, ...(health ? { health } : {}) });
    }
    // What needs attention first: at risk, then watch, then on track, then information only; by name within each.
    const severity = (h?: string) => (h === 'at risk' ? 0 : h === 'watch' ? 1 : h === 'on track' ? 2 : 3);
    metrics.sort((a, b) => severity(a.health) - severity(b.health) || a.label.localeCompare(b.label));
    // Where things stand: the types of the person's navigation, then those their metrics count, by lifecycle stage.
    // The lifecycle is the first dimension methods move; a classifying one, such as a study's phase, is not a lifecycle.
    const lifecycles: HomeView['lifecycles'] = [];
    const types = new Map(this.navigation(principal).flatMap((d) => d.types).map((t) => [t.type, t]));
    for (const m of metrics) {
      if (types.has(m.type)) continue;
      const t = this.q(`SELECT ?label ?plural WHERE { <${m.type}> rdfs:label ?label ; p:pluralLabel ?plural }`)[0];
      types.set(m.type, { type: m.type, label: t.label, pluralLabel: t.plural, count: m.total });
    }
    for (const t of types.values()) {
      const dim = this.q(`SELECT ?d ?label WHERE { ?d p:dimensionOf <${t.type}> ; p:order ?order ; rdfs:label ?label FILTER NOT EXISTS { ?d p:chosenOnCreate true } } ORDER BY ?order LIMIT 1`)[0];
      if (!dim || !t.count) continue;
      const stages = this.q(`SELECT ?v ?label (COUNT(?o) AS ?n) WHERE { <${dim.d}> p:valuesFrom ?s . ?v skos:inScheme ?s ; skos:prefLabel ?label ; p:order ?order . FILTER NOT EXISTS { ?v p:valueStatus p:ValueStatus-deprecated }
          OPTIONAL { ?o a <${t.type}> ; <${dim.d}> ?v ${this.scopeFilter(principal, '?o')} } } GROUP BY ?v ?label ?order ORDER BY ?order`).map((r) => ({ value: r.v, label: r.label, count: Number(r.n) }));
      const total = stages.reduce((a, b) => a + b.count, 0);
      if (total) lifecycles.push({ type: t.type, label: t.label, pluralLabel: t.pluralLabel, dimension: dim.label, total, stages });
    }
    const since = new Date(this.now().getTime() - 7 * 86_400_000).toISOString();
    const doneLast7Days = Number(this.q(`SELECT (COUNT(DISTINCT ?c) AS ?n) WHERE { GRAPH ?c { ?c a p:Commit ; prov:wasAssociatedWith <${principal.person}> ; prov:startedAtTime ?at }
        FILTER(?at >= "${since}"^^xsd:dateTime) }`)[0].n);
    return { metrics, lifecycles, doneLast7Days };
  }

  /**
   * The objects a metric counts: its type, in its states (values of one dimension are alternatives), past due if it says so,
   * within the principal's scope, and reaching the principal along its principal path if it has one.
   */
  private metricMatches(principal: Principal, metric: string, type: string, today: string): string[] {
    const states = this.q(`SELECT ?v WHERE { <${metric}> p:inState ?v }`).map((r) => r.v);
    const due = this.q(`SELECT ?p ?days WHERE { <${metric}> p:pastDue ?p OPTIONAL { <${metric}> p:dueWithin/p:parameterValue ?days } }`)[0];
    // Due within some days as well as past: before the day after the last of them.
    const before = due?.days ? new Date(Date.parse(`${today}T00:00:00Z`) + (Number(due.days) + 1) * 86_400_000).toISOString().slice(0, 10) : today;
    const toPrincipal = this.q(`SELECT ?path WHERE { <${metric}> p:principalPath ?path }`)[0]?.path;
    return this.matching(principal, type, states, due?.p, before, toPrincipal ? [`?o ${this.pathSparql(toPrincipal)} <${principal.person}>`] : []);
  }

  /** A type's objects within the principal's scope that are in these states, where values of one dimension are alternatives, and whose date is before a day. */
  private matching(principal: Principal, type: string, states: string[], pastDue: string | undefined, before: string, where: string[] = []): string[] {
    const byDimension = new Map<string, string[]>();
    if (states.length) {
      for (const { v, d } of this.q(`SELECT ?v ?d WHERE { VALUES ?v { ${states.map((v) => `<${v}>`).join(' ')} } ?d p:dimensionOf <${type}> ; p:valuesFrom ?s . ?v skos:inScheme ?s }`)) {
        byDimension.set(d, [...(byDimension.get(d) ?? []), v]);
      }
    }
    const patterns = [...byDimension].map(([d, vs], i) => `?o <${d}> ?v${i} FILTER(?v${i} IN (${vs.map((v) => `<${v}>`).join(', ')}))`);
    if (pastDue) patterns.push(`?o <${pastDue}> ?date FILTER(?date < "${before}"^^xsd:date)`);
    return this.q(`SELECT DISTINCT ?o WHERE { ?o a <${type}> . ${[...patterns, ...where].join(' . ')} ${this.scopeFilter(principal, '?o')} } ORDER BY ?o`).map((r) => r.o);
  }

  private healthOf(count: number, watch?: string, risk?: string, more?: string): HomeView['metrics'][number]['health'] {
    if (watch === undefined) return undefined;
    const [w, r, better] = [Number(watch), Number(risk ?? watch), more === 'true'];
    return better ? (count <= r ? 'at risk' : count <= w ? 'watch' : 'on track') : count >= r ? 'at risk' : count >= w ? 'watch' : 'on track';
  }

  /** A metric and exactly the objects it counts, for its own page (spec 5.1, Home, From a metric to its objects). */
  metricObjects(principal: Principal, metricId: string): { metric: HomeView['metrics'][number]; objects: ObjectSummary[] } {
    this.authorize(principal);
    const metric = this.term(metricId);
    const m = this.q(`SELECT ?label ?comment ?type ?plural ?watch ?risk ?more WHERE { <${metric}> a p:Metric ; rdfs:label ?label ; rdfs:comment ?comment ; p:metricOf ?type .
        ?type p:pluralLabel ?plural OPTIONAL { <${metric}> p:watchAt ?watch } OPTIONAL { <${metric}> p:riskAt ?risk } OPTIONAL { <${metric}> p:moreIsBetter ?more } }`)[0];
    if (!m) throw new GatewayError(404, ['No such metric']);
    if (!this.canRead(principal, m.type)) throw new GatewayError(403, ['Your role cannot read these objects']);
    const objects = this.metricMatches(principal, metric, m.type, this.now().toISOString().slice(0, 10)).map((o) => this.summary(o));
    this.recordAgentReads(principal, objects.map((o) => o.iri));
    const total = Number(this.q(`SELECT (COUNT(?o) AS ?n) WHERE { ?o a <${m.type}> ${this.scopeFilter(principal, '?o')} }`)[0].n);
    const health = this.healthOf(objects.length, m.watch, m.risk, m.more);
    return {
      metric: { metric, label: m.label, comment: m.comment, type: m.type, typeLabel: this.typeLabels(m.type).typeLabel, pluralLabel: m.plural, count: objects.length, total, ...(health ? { health } : {}) },
      objects,
    };
  }

  // ---------------------------------------------------------------- creating and editing (spec 5.3)

  /** Whether the principal may create objects of a type: a permission, never for a type that comes only through methods. */
  private mayCreate(principal: Principal, type: string): boolean {
    return this.effective(principal).creating(type).length > 0 && !ask(this.graph.store, `ASK { <${type}> p:onlyThroughMethods true }`);
  }

  /** The containment that makes a type part of another: its one-valued link to the object it belongs to, and that object's types. */
  private parentLinkOf(type: string): { property: string; label: string; targets: string[] } | undefined {
    const r = this.q(`SELECT ?rel ?label ?ps WHERE { ?shape (sh:targetClass|p:describes) <${type}> ; sh:property ?ps . ?ps sh:path ?rel ; sh:maxCount 1 .
        ?rel p:partOf true ; rdfs:label ?label }`)[0];
    if (!r) return undefined;
    return { property: r.rel, label: r.label, targets: this.targetsOf(r.ps) };
  }

  private targetsOf(propertyShape: string): string[] {
    return this.q(`SELECT DISTINCT ?t WHERE { { <${propertyShape}> sh:class ?t } UNION { <${propertyShape}> sh:or/rdf:rest*/rdf:first/sh:class ?t } }`).map((r) => r.t);
  }

  /** The fields of a type's form: the title's properties, the parent and classifying states first and required, then the rest. */
  private formFields(principal: Principal, type: string, mode: 'create' | 'edit', object?: string, links = true): FormField[] {
    const hidden = this.hidden(principal);
    const template = this.q(`SELECT ?t WHERE { <${type}> p:titleTemplate ?t }`)[0]?.t ?? '';
    const titled = new Set(templateProperties(template.split(' | ')[0], titlePrefixes(this.graph.store)));
    const parent = this.parentLinkOf(type);
    // Properties set from the principal or only by methods, such as who answers for an agent or why it was suspended, are in no form.
    const shapes = this.q(`SELECT ?ps ?path ?dt ?max ?min ?maxLength ?name ?label ?order WHERE { ?shape (sh:targetClass|p:describes) <${type}> ; sh:property ?ps . ?ps sh:path ?path .
        OPTIONAL { ?ps sh:datatype ?dt } OPTIONAL { ?ps sh:maxLength ?maxLength } OPTIONAL { ?ps sh:maxCount ?max } OPTIONAL { ?ps sh:minCount ?min } OPTIONAL { ?ps sh:name ?name } OPTIONAL { ?path rdfs:label ?label } OPTIONAL { ?path p:order ?order }
        OPTIONAL { ?ps sh:order ?shapeOrder }
        FILTER(?path != p:identifier) FILTER NOT EXISTS { ?path p:setOnCreateFrom ?from } FILTER NOT EXISTS { ?path p:setOnlyByMethods true } } ORDER BY ?shapeOrder`);
    const current = (property: string) => (object ? this.q(`SELECT ?v WHERE { <${object}> <${property}> ?v }`)[0]?.v : undefined);
    // Only objects that meet the property's node shapes qualify, such as a role for agents.
    const objectChoices = (types: string[], ps: string) => {
      const nodeShapes = this.q(`SELECT ?n WHERE { <${ps}> sh:node|p:offersOnly ?n }`).map((r) => r.n);
      const objects = types.filter((t) => t !== `${NS.p}Person` && this.canRead(principal, t))
        .flatMap((t) => this.q(`SELECT ?o WHERE { ?o a <${t}> ; p:identifier ?id ${this.scopeFilter(principal, '?o')} } ORDER BY ?id`).map((r) => this.summary(r.o)))
        .filter((o) => nodeShapes.every((n) => this.conformsSync(o.iri, n)))
        .map((o) => ({ value: o.iri, label: o.title && o.title !== o.identifier ? `${o.identifier} · ${o.title}` : o.identifier }));
      // People are known by name, not identifier, such as the person an assignment assigns.
      const people = types.includes(`${NS.p}Person`) ? this.people().map((p) => ({ value: p.person, label: p.name })) : [];
      return [...objects, ...people];
    };
    const fields: FormField[] = [];
    for (const sh of shapes) {
      if (hidden.has(sh.path)) continue;
      const label = sh.label ?? sh.name ?? sh.path.split('#').pop()!;
      const name = sh.path.split(/[#/]/).pop()!;
      const base = { name, property: sh.path, label: label[0].toUpperCase() + label.slice(1) };
      const isDimension = ask(this.graph.store, `ASK { <${sh.path}> a p:StateDimension }`);
      const isRelationship = ask(this.graph.store, `ASK { <${sh.path}> a p:Relationship }`);
      const value = current(sh.path);
      if (isDimension) {
        // Only classifying states are chosen; lifecycles start at their first value and only methods move them.
        if (!ask(this.graph.store, `ASK { <${sh.path}> p:chosenOnCreate true }`)) continue;
        const choices = this.q(`SELECT ?value ?label WHERE { <${sh.path}> p:valuesFrom ?s . ?value skos:inScheme ?s ; skos:prefLabel ?label ; p:order ?order FILTER NOT EXISTS { ?value p:valueStatus p:ValueStatus-deprecated } } ORDER BY ?order`);
        fields.push({ ...base, kind: 'choice', required: true, choices: choices.map((c) => ({ value: c.value, label: c.label })), ...(value ? { value } : {}) });
      } else if (isRelationship) {
        if (!links) continue;
        // Many-valued links are kept in the object's tabs, except one the object needs to exist, chosen on create (spec 5.3).
        const many = sh.max !== '1';
        if (many && (mode === 'edit' || Number(sh.min ?? 0) < 1)) continue;
        const isParent = parent?.property === sh.path;
        if (isParent && mode === 'edit') continue; // An object does not move between the objects it belongs to.
        // A link is named by the type it reaches, such as Protocol, unless it reaches several, such as a program or an opportunity.
        const targets = this.targetsOf(sh.ps);
        const targetLabel = targets.length === 1 ? this.q(`SELECT ?l WHERE { <${targets[0]}> rdfs:label ?l }`)[0]?.l?.replace(/^./, (c) => c.toUpperCase()) : undefined;
        const plural = many && targets.length === 1 ? this.q(`SELECT ?l WHERE { <${targets[0]}> p:pluralLabel ?l }`)[0]?.l?.replace(/^./, (c) => c.toUpperCase()) : undefined;
        fields.push({ ...base, ...(plural ? { label: plural } : targetLabel ? { label: targetLabel } : {}), kind: 'object', ...(many ? { many: true } : {}), required: isParent || titled.has(sh.path) || Number(sh.min ?? 0) > 0, choices: objectChoices(targets, sh.ps), ...(value ? { value } : {}) });
      } else if (sh.max === '1' && !sh.dt && ask(this.graph.store, `ASK { <${sh.ps}> sh:in ?list }`)) {
        // One of a closed list of coded values, such as a look's typeface (spec 3.1, Looks), in its values' order.
        const choices = this.q(`SELECT ?value ?label ?order WHERE { <${sh.ps}> sh:in/rdf:rest*/rdf:first ?value . ?value skos:prefLabel ?label OPTIONAL { ?value p:order ?order } } ORDER BY ?order`);
        fields.push({ ...base, kind: 'choice', required: Number(sh.min ?? 0) > 0, choices: choices.map((c) => ({ value: c.value, label: c.label })), ...(value ? { value } : {}) });
      } else if (sh.dt && sh.max === '1' && (sh.dt === `${NS.p}BrandColor` || sh.dt === `${NS.p}SvgImage`)) {
        // A look's brand color and logo, checked wherever given (spec 3.1, Looks).
        fields.push({ ...base, kind: sh.dt === `${NS.p}BrandColor` ? 'color' : 'svg', required: Number(sh.min ?? 0) > 0, ...(value ? { value } : {}) });
      } else if (sh.dt && sh.max === '1') {
        // A name the title shows is one line, as is text its shape keeps short, such as a product name; other text may run longer.
        const short = sh.maxLength !== undefined && Number(sh.maxLength) <= SHORT_TEXT;
        const kind = sh.dt === `${NS.xsd}decimal` || sh.dt === `${NS.xsd}integer` ? 'number' : sh.dt === `${NS.xsd}date` ? 'date' : sh.dt === `${NS.xsd}anyURI` ? 'url' : titled.has(sh.path) || short ? 'line' : 'text';
        fields.push({ ...base, kind, required: titled.has(sh.path) || Number(sh.min ?? 0) > 0, ...(value ? { value } : {}) });
      }
    }
    // Required first: the parent, then the title's properties and the classifying states, then the rest, each in shape order.
    const rank = (f: FormField) => (f.property === parent?.property ? 0 : f.required ? 1 : 2);
    return fields.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i).map(({ f }) => f);
  }

  /** Checks a form's values against its fields: required ones given, numbers and dates well formed, choices allowed. */
  private checkForm(fields: FormField[], values: Record<string, string>, editing: boolean): Map<FormField, Term | Term[] | undefined> {
    const problems: string[] = [];
    const resolved = new Map<FormField, Term | Term[] | undefined>();
    for (const name of Object.keys(values)) if (!fields.some((f) => f.name === name)) problems.push(`Unknown field ${name}`);
    for (const f of fields) {
      if (!(f.name in values) && editing) continue; // Not given: left as it is.
      const raw = (values[f.name] ?? '').trim();
      if (!raw) {
        if (f.required) problems.push(`${f.label} is required`);
        else resolved.set(f, undefined);
        continue;
      }
      if (f.many) {
        // Several objects, sent separated by spaces, each one of the choices, none twice.
        const chosen = [...new Set(raw.split(/\s+/).filter(Boolean))];
        const wrong = chosen.filter((v) => !f.choices?.some((c) => c.value === v));
        if (wrong.length) problems.push(`${f.label}: ${wrong.length === 1 ? 'one is' : 'some are'} not among the allowed choices`);
        else resolved.set(f, chosen.map((v) => namedNode(v)));
        continue;
      }
      const dt = this.q(`SELECT ?dt WHERE { ?ps sh:path <${f.property}> ; sh:datatype ?dt } LIMIT 1`)[0]?.dt;
      const problem =
        f.kind === 'number' && !/^-?\d+(\.\d+)?$/.test(raw) ? `${f.label} must be a number`
        : f.kind === 'number' && dt === `${NS.xsd}integer` && !/^-?\d+$/.test(raw) ? `${f.label} must be a whole number`
        : f.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${f.label} must be a date`
        : f.kind === 'url' && !URL.canParse(raw) ? `${f.label} must be a web address`
        : (f.kind === 'choice' || f.kind === 'object') && !f.choices?.some((c) => c.value === raw) ? `${f.label} is not one of the allowed choices`
        : undefined;
      if (problem) {
        problems.push(problem);
        continue;
      }
      if (f.kind === 'color' || f.kind === 'svg') {
        const looks = lookValueProblems(f.label, f.kind, raw);
        if (looks.problems.length) problems.push(...looks.problems);
        else resolved.set(f, literal(looks.value, namedNode(dt!)));
        continue;
      }
      resolved.set(f, f.kind === 'choice' || f.kind === 'object' ? namedNode(raw) : literal(raw, namedNode(dt ?? `${NS.xsd}string`)));
    }
    if (problems.length) throw new GatewayError(400, problems);
    return resolved;
  }

  /** The field that names an object: the first of its title's that is text the form asks for (spec 3.1, Title). */
  private titledBy(type: string, fields: FormField[]): string | undefined {
    const template = this.q(`SELECT ?t WHERE { <${type}> p:titleTemplate ?t }`)[0]?.t ?? '';
    const titled = templateProperties(template.split(' | ')[0], titlePrefixes(this.graph.store));
    return titled.map((t) => fields.find((f) => f.property === t && (f.kind === 'line' || f.kind === 'text'))?.name).find(Boolean);
  }

  /** The form to create an object of a type, inside a parent when given (spec 5.3). */
  createForm(principal: Principal, type: string, parentId?: string): ObjectForm {
    this.authorize(principal);
    if (!ask(this.graph.store, `ASK { <${type}> a p:ObjectType }`)) throw new GatewayError(404, ['No such type']);
    if (ask(this.graph.store, `ASK { <${type}> p:onlyThroughMethods true }`)) throw new GatewayError(400, ['Objects of this type come only through the methods that create them']);
    if (!this.mayCreate(principal, type)) throw new GatewayError(403, ['Your role cannot create objects of this type']);
    const parent = parentId ? this.resolveFor(principal, parentId) : undefined;
    let fields = this.formFields(principal, type, 'create');
    if (parent) {
      const link = this.parentLinkFor(type, parent);
      // Inside a parent, the field that names it is given already; a parent on its own side links to the new object.
      fields = fields.filter((f) => f.property !== link.property);
    }
    const typeLabel = this.q(`SELECT ?l WHERE { <${type}> rdfs:label ?l }`)[0].l;
    const startingPoints = this.startingPoints(principal, type);
    const titledBy = this.titledBy(type, fields);
    return { mode: 'create', type, typeLabel, fields, ...(titledBy ? { titledBy } : {}), ...(parent ? { parent: this.summary(parent) } : {}), ...(startingPoints.length ? { startingPoints } : {}) };
  }

  /**
   * Starting points (spec 3.3): the ways an approved skill names to begin creating a type, for a role that may create it,
   * in order, each available when the platform can run its beginning here, or else with why not.
   */
  private startingPoints(principal: Principal, type: string): StartingPointView[] {
    const today = this.today();
    return this.q(`SELECT ?skill ?skillLabel ?sp WHERE {
        ?skill a p:Skill ; p:serves p:Create ; p:forType <${type}> ; rdfs:label ?skillLabel ; p:approvedOn ?approved ; p:startingPoint ?sp .
        FILTER(STR(?approved) <= "${today}")
        FILTER(NOT EXISTS { ?skill p:usableBy ?r } || EXISTS { ${this.rolesValues(principal, '?held')} ?skill p:usableBy ?held })
        ?sp p:order ?order } ORDER BY ?skillLabel ?order`).map((r) => this.startingPoint(principal, type, r.sp, { skill: r.skill, skillLabel: r.skillLabel }));
  }

  private startingPoint(principal: Principal, type: string, point: string, skill: { skill: string; skillLabel: string }): StartingPointView {
    const r = this.q(`SELECT ?label ?description ?begins ?why ?tool ?toolText WHERE { <${point}> rdfs:label ?label ; rdfs:comment ?description .
        OPTIONAL { <${point}> p:begins ?begins . OPTIONAL { ?begins p:notYetBecause ?why } }
        OPTIONAL { <${point}> p:opensIn ?t . ?t rdfs:label ?tool ; rdfs:comment ?toolText } }`)[0];
    const view = { startingPoint: point, label: r.label, description: r.description, ...skill, ...(r.tool ? { tool: { label: r.tool, description: r.toolText, connected: false as const } } : {}) };
    if (!r.begins) {
      const options = this.q(`SELECT ?o WHERE { <${point}> p:option ?o . ?o p:order ?order } ORDER BY ?order`).map(({ o }) => this.startingPoint(principal, type, o, skill));
      const available = options.some((o) => o.available);
      return { ...view, options, available, ...(available ? {} : { notYet: options[0]?.notYet ?? 'It names no way to begin.' }) };
    }
    const cannot = (notYet: string) => ({ ...view, begins: r.begins, available: false, notYet });
    const why = r.why ?? 'The platform cannot begin this way yet.';
    if (r.begins === `${NS.p}BeginWithForm`) return { ...view, begins: r.begins, available: true };
    if (r.begins === `${NS.p}BeginFromTemplate`) {
      const templates = this.objectTemplates(principal, type);
      return templates.length ? { ...view, begins: r.begins, available: true, templates } : cannot(why);
    }
    if (r.begins === `${NS.p}BeginFromDocument`) {
      if (!this.readableParts(principal, point).length) return cannot('Your role cannot create what a document would bring.');
      return this.options.readingModel ? { ...view, begins: r.begins, available: true } : cannot(why);
    }
    return cannot(why);
  }

  // ---------------------------------------------------------------- an object begun as a whole (spec 3.3, Starting points)

  /** The templates of a type that are approved by today, in order. */
  private objectTemplates(principal: Principal, type: string): ObjectTemplateView[] {
    return this.q(`SELECT ?t ?label ?description ?version WHERE { ?t a p:ObjectTemplate ; p:forType <${type}> ; rdfs:label ?label ; rdfs:comment ?description ; p:templateVersion ?version ; p:approvedOn ?approved ; p:order ?order
        FILTER(STR(?approved) <= "${this.today()}") } ORDER BY ?order`).map((r) => ({
      template: r.t,
      label: r.label,
      description: r.description,
      version: r.version,
      blanks: this.q(`SELECT ?name ?label WHERE { <${r.t}> p:blank ?b . ?b p:blankName ?name ; rdfs:label ?label ; p:order ?order } ORDER BY ?order`).map((b) => ({ name: b.name, label: b.label })),
      brings: this.q(`SELECT ?type ?label ?plural (COUNT(?part) AS ?n) (MIN(?order) AS ?first) WHERE { <${r.t}> p:templatePart ?part . GRAPH <${TEMPLATE_PARTS}> { ?part p:partType ?type ; p:order ?order } ?type rdfs:label ?label ; p:pluralLabel ?plural } GROUP BY ?type ?label ?plural ORDER BY ?first`)
        .filter((b) => this.canRead(principal, b.type))
        .map((b) => ({ label: Number(b.n) === 1 ? b.label : b.plural, count: Number(b.n) })),
    }));
  }

  /** An approved template of the type with its blanks filled in, as an object's values and parts. */
  private templateContent(principal: Principal, type: string, template: string, given: Record<string, string> = {}): { label: string; content: WholeContent } {
    const found = this.objectTemplates(principal, type).find((t) => t.template === template);
    if (!found) throw new GatewayError(404, ['No such template']);
    const problems = Object.keys(given).filter((n) => !found.blanks.some((b) => b.name === n)).map((n) => `Unknown blank ${n}`);
    const blanks: Record<string, string> = {};
    for (const b of found.blanks) {
      const value = (given[b.name] ?? '').trim().replace(/\s+/g, ' ');
      if (!value) problems.push(`${b.label} is required`);
      else if (value.length > LONGEST_BLANK) problems.push(`${b.label} is at most ${LONGEST_BLANK} characters`);
      blanks[b.name] = value;
    }
    if (problems.length) throw new GatewayError(400, problems);
    const root = this.q(`SELECT ?o WHERE { <${template}> p:templateObject ?o }`)[0].o;
    const nodes = this.q(`SELECT ?part ?type WHERE { <${template}> p:templatePart ?part . GRAPH <${TEMPLATE_PARTS}> { ?part p:partType ?type ; p:order ?order } } ORDER BY ?order`);
    const keys = new Map([[root, WHOLE], ...nodes.map((n): [string, string] => [n.part, n.part.slice(n.part.lastIndexOf('-') + 1)])]);
    const valuesOf = (node: string): RawValue[] =>
      (this.graph.store.match(namedNode(node), null, null, namedNode(TEMPLATE_PARTS)) as oxigraph.Quad[])
        .filter((q) => q.predicate.value !== RDF_TYPE && !q.predicate.value.startsWith(NS.p))
        .map((q): RawValue => {
          const property = q.predicate.value;
          if (q.object.termType === 'Literal') return { property, text: fillBlanks(q.object.value, blanks), datatype: q.object.datatype.value };
          const ref = keys.get(q.object.value);
          return ref ? { property, ref } : { property, iri: q.object.value };
        });
    // The object's own values fill its form, by field; only the parts are copied as they are.
    const values: Record<string, string> = {};
    for (const v of valuesOf(root)) values[v.property.split(/[#/]/).pop()!] = 'text' in v ? v.text : 'iri' in v ? v.iri : '';
    return { label: `${found.label}, version ${found.version}`, content: { values, parts: nodes.map((n) => ({ key: keys.get(n.part)!, type: n.type, values: valuesOf(n.part) })) } };
  }

  /** The key of the part each part belongs to, along its type's containment, unless it belongs to the object itself. */
  private partWithin(part: RawPart): string | undefined {
    const link = this.parentLinkOf(part.type)?.property;
    const held = part.values.find((v) => v.property === link);
    return held && 'ref' in held && held.ref !== WHOLE ? held.ref : undefined;
  }

  /** The parts of a content as the person reads them: of the types and properties their role sees. */
  private wholeParts(principal: Principal, content: WholeContent): { parts: WholePart[]; unseen: number } {
    const hidden = this.hidden(principal);
    const prefixes = titlePrefixes(this.graph.store);
    const labelOf = (iri: string) => this.q(`SELECT ?l WHERE { <${iri}> rdfs:label|skos:prefLabel ?l } LIMIT 1`)[0]?.l ?? iri.split(/[#/]/).pop()!;
    const labels = new Map<string, string>();
    const label = (iri: string) => labels.get(iri) ?? labels.set(iri, labelOf(iri)).get(iri)!;
    const titled = new Map<string, string[]>();
    const titleOf = (part: RawPart): string => {
      if (!titled.has(part.type)) titled.set(part.type, templateProperties((this.q(`SELECT ?t WHERE { <${part.type}> p:titleTemplate ?t }`)[0]?.t ?? '').split(' | ')[0], prefixes));
      const words = titled.get(part.type)!.filter((t) => !hidden.has(t)).flatMap((t) => part.values.flatMap((v) => (v.property === t && 'text' in v ? [v.text] : [])));
      return words.join(', ') || label(part.type);
    };
    const seen = content.parts.filter((p) => this.canRead(principal, p.type));
    const titles = new Map(seen.map((p) => [p.key, titleOf(p)]));
    const parts = seen.map((p): WholePart => {
      const within = this.partWithin(p);
      const parent = this.parentLinkOf(p.type)?.property;
      const { typeLabel, pluralLabel } = { typeLabel: label(p.type), pluralLabel: this.q(`SELECT ?l WHERE { <${p.type}> p:pluralLabel ?l }`)[0]?.l ?? label(p.type) };
      const grouped = new Map<string, string[]>();
      for (const v of p.values) {
        if (hidden.has(v.property) || v.property === parent || titled.get(p.type)!.includes(v.property)) continue;
        const text = 'text' in v ? v.text : 'iri' in v ? label(v.iri) : titles.get(v.ref);
        if (text) grouped.set(v.property, [...(grouped.get(v.property) ?? []), text]);
      }
      const details = [...grouped].map(([property, values]) => ({ label: label(property).replace(/^./, (c) => c.toUpperCase()), value: values.join(', ') }));
      return { key: p.key, type: p.type, typeLabel, pluralLabel, title: titles.get(p.key)!, details, ...(within ? { within } : {}), ...(p.page ? { page: p.page } : {}) };
    });
    return { parts, unseen: content.parts.length - seen.length };
  }

  /** The starting point of the type, wherever it is offered, when it can run now. */
  private availableStart(principal: Principal, type: string, begins: string): StartingPointView {
    const all = this.startingPoints(principal, type).flatMap((s) => [s, ...(s.options ?? [])]);
    const point = all.find((s) => s.begins === `${NS.p}${begins}` && s.available) ?? all.find((s) => s.begins === `${NS.p}${begins}`);
    if (!point) throw new GatewayError(400, ['An object of this type cannot begin this way']);
    if (!point.available) throw new GatewayError(400, [point.notYet!]);
    return point;
  }

  /**
   * Opens what a new object begins from, for the person to complete (spec 3.3, A whole): a template with its blanks filled
   * in, or an uploaded document, read by the connected model. Nothing in the graph changes; a document's reading is kept.
   */
  async startWhole(principal: Principal, type: string, given: { template?: string; blanks?: Record<string, string>; file?: { name: string; data: string } }): Promise<WholeStart> {
    const form = this.createForm(principal, type);
    if (Boolean(given.template) === Boolean(given.file)) throw new GatewayError(400, ['Give a template or a document, one of the two']);
    const own = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).filter(([name]) => form.fields.some((f) => f.name === name)));
    if (given.template) {
      this.availableStart(principal, type, 'BeginFromTemplate');
      const { label, content } = this.templateContent(principal, type, given.template, given.blanks);
      return { from: { template: given.template }, label, values: own(content.values), ...this.wholeParts(principal, content) };
    }
    const point = this.availableStart(principal, type, 'BeginFromDocument');
    const kept = await this.keepGiven({ file: given.file }, true);
    if (kept.view.kind !== 'document') throw new GatewayError(400, ['Upload a PDF']);
    const document = { name: kept.view.name, data: this.exports.read(kept.location)!, pages: kept.view.pages ?? 0 };
    const { content, leftOut, model } = await this.readDocument(principal, form, point.startingPoint, document);
    const reading = await this.keepReading(principal, type, kept.location, kept.view, content, model);
    return { from: { reading }, label: document.name, values: content.values, ...this.wholeParts(principal, content), model, leftOut };
  }

  /** The types of part a starting point reads from a document, of those the principal may create: nobody has approved its content. */
  private readableParts(principal: Principal, point: string): string[] {
    const named = this.q(`SELECT ?t WHERE { <${point}> p:bringsPart ?t . ?t rdfs:label ?l } ORDER BY ?l`).map((r) => r.t).filter((t) => this.mayCreate(principal, t) && this.canRead(principal, t));
    // A part whose own container is not read has nowhere to belong.
    const type = this.q(`SELECT ?t WHERE { ?s p:startingPoint/p:option? <${point}> ; p:forType ?t }`)[0]?.t;
    let kept = named;
    for (let before = -1; before !== kept.length; ) {
      before = kept.length;
      kept = kept.filter((t) => this.parentLinkOf(t)?.targets.some((x) => x === type || kept.includes(x)));
    }
    return kept;
  }

  /** A part type's fields: its own, and its links to other parts, each with the types it may reach. The link to the object itself is made by the gateway. */
  private partFields(principal: Principal, whole: string, type: string, types: string[]): { fields: FormField[]; links: Map<string, string[]> } {
    const parent = this.parentLinkOf(type);
    const hidden = this.hidden(principal);
    const links = new Map<string, string[]>();
    const fields = this.formFields(principal, type, 'create', undefined, false);
    for (const r of this.q(`SELECT ?ps ?path ?max ?min ?label WHERE { ?shape (sh:targetClass|p:describes) <${type}> ; sh:property ?ps . ?ps sh:path ?path . ?path a p:Relationship ; rdfs:label ?label ; p:order ?order
        OPTIONAL { ?ps sh:maxCount ?max } OPTIONAL { ?ps sh:minCount ?min } FILTER NOT EXISTS { ?path p:setOnlyByMethods true } } ORDER BY ?order`)) {
      const to = this.targetsOf(r.ps).filter((t) => types.includes(t));
      if (hidden.has(r.path) || !to.length || (r.path === parent?.property && parent.targets.includes(whole))) continue;
      links.set(r.path, to);
      fields.push({ name: r.path.split(/[#/]/).pop()!, property: r.path, label: r.label, kind: 'object', required: r.path === parent?.property || Number(r.min ?? 0) > 0, ...(r.max === '1' ? {} : { many: true }), choices: [] });
    }
    return { fields, links };
  }

  /** Reads a document into the object's fields and parts, checked as a form is, asking again with what did not pass (spec 3.3). */
  private async readDocument(principal: Principal, form: ObjectForm, point: string, document: ReadingRequest['document']): Promise<{ content: WholeContent; leftOut: NonNullable<WholeStart['leftOut']>; model: string }> {
    const short = (iri: string) => iri.split(/[#/]/).pop()!;
    const types = this.readableParts(principal, point);
    const shapes = new Map(types.map((t) => [t, this.partFields(principal, form.type, t, types)]));
    // The object's links to what is already in the graph are the person's to choose, never read.
    const own = form.fields.filter((f) => f.kind !== 'object');
    const readable = (type: string, fields: FormField[], links?: Map<string, string[]>): ReadableType => {
      const t = this.q(`SELECT ?l ?c WHERE { <${type}> rdfs:label ?l OPTIONAL { <${type}> rdfs:comment ?c } }`)[0];
      return {
        name: short(type),
        label: t.l,
        ...(t.c ? { description: t.c } : {}),
        fields: fields.map((f): ReadableField => {
          const d = this.q(`SELECT ?c ?dt WHERE { OPTIONAL { <${f.property}> rdfs:comment ?c } OPTIONAL { ?ps sh:path <${f.property}> ; sh:datatype ?dt } } LIMIT 1`)[0];
          return {
            name: f.name,
            label: f.label,
            kind: f.kind === 'object' ? 'link' : f.kind === 'number' ? (d?.dt === `${NS.xsd}integer` ? 'wholeNumber' : 'number') : f.kind === 'date' || f.kind === 'choice' ? f.kind : 'text',
            ...(d?.c ? { description: d.c } : {}),
            required: f.required,
            ...(f.kind === 'choice' ? { choices: f.choices!.map((c) => ({ name: short(c.value), label: c.label })) } : {}),
            ...(links?.has(f.property) ? { to: links.get(f.property)!.map(short), ...(f.many ? { many: true } : {}) } : {}),
          };
        }),
      };
    };
    const request: ReadingRequest = { document, object: readable(form.type, own), parts: types.map((t) => readable(t, shapes.get(t)!.fields, shapes.get(t)!.links)), mostParts: MOST_PARTS };
    for (let asked = 1; ; asked++) {
      const written = await this.askToRead(request);
      const read = this.checkRead(own, shapes, written, document.pages);
      if (read.leftOut.length && asked < DRAFTS_ASKED) {
        request.refused = { values: written.values, parts: written.parts, problems: read.leftOut.flatMap((l) => l.problems.map((p) => `${l.key ? `${l.key}, ` : ''}${l.label}: ${p}`)) };
        continue;
      }
      if (!read.content.parts.length && !Object.keys(read.content.values).length) throw new GatewayError(502, [`Nothing in ${document.name} could be read as a ${form.typeLabel}. Is it the right document?`]);
      return { content: read.content, leftOut: read.leftOut.map(({ label, problems }) => ({ label, problems })), model: written.model };
    }
  }

  private async askToRead(request: ReadingRequest): Promise<WrittenWhole> {
    try {
      return await this.options.readingModel!.read(request);
    } catch (error) {
      console.warn('The model could not read the document.', error instanceof Error ? error.message : error);
      throw new GatewayError(502, [withCause('The model could not read the document. Nothing was created.', error)]);
    }
  }

  /** What a model read, checked field by field as a form is: what passes, and what is left out with why. */
  private checkRead(own: FormField[], shapes: Map<string, { fields: FormField[]; links: Map<string, string[]> }>, written: WrittenWhole, pages: number): { content: WholeContent; leftOut: LeftOut[] } {
    const short = (iri: string) => iri.split(/[#/]/).pop()!;
    const leftOut: LeftOut[] = [];
    let dropped: LeftOut[] = [];
    const capital = (label: string) => label.replace(/^./, (c) => c.toUpperCase());
    const prefixes = titlePrefixes(this.graph.store);
    // A part is named to the person by its type and title, and to the model by its key.
    const named = (type: string, part: WrittenPart) => {
      const template = this.q(`SELECT ?t WHERE { <${type}> p:titleTemplate ?t }`)[0]?.t ?? '';
      const title = templateProperties(template.split(' | ')[0], prefixes).flatMap((t) => part.values.filter((v) => v.field === short(t)).map((v) => v.value.trim())).filter(Boolean).join(', ');
      const { typeLabel } = this.typeLabels(type);
      return { label: title ? `${typeLabel} “${title.length > 80 ? `${title.slice(0, 79)}…` : title}”` : typeLabel, key: part.key };
    };
    // While it is checked, a link to a part is written as an identifier of its own.
    const PART = 'urn:part:';
    // A choice is given by its short name.
    const given = (fields: FormField[], values: WrittenPart['values']) =>
      Object.fromEntries(values.filter((v) => v.value.trim()).map((v) => [v.field, fields.find((f) => f.name === v.field)?.choices?.find((c) => short(c.value) === v.value.trim())?.value ?? v.value]));
    const checked = (fields: FormField[], values: Record<string, string>): Map<FormField, Term | Term[] | undefined> | string[] => {
      try {
        return this.checkForm(fields, values, true);
      } catch (error) {
        if (error instanceof GatewayError) return error.reasons;
        throw error;
      }
    };
    const values: Record<string, string> = {};
    for (const [name, value] of Object.entries(given(own, written.values))) {
      const one = checked(own, { [name]: value });
      if (Array.isArray(one)) leftOut.push({ label: own.find((f) => f.name === name)?.label ?? name, problems: one });
      else values[name] = value.trim();
    }
    const typeOf = new Map([...shapes.keys()].map((t) => [short(t), t]));
    const parts = new Map<string, { part: WrittenPart; type: string }>();
    for (const part of written.parts) {
      const t = typeOf.get(part.type);
      const label = t ? named(t, part).label : part.type;
      if (!t) leftOut.push({ label, key: part.key, problems: ['It is of no type that was asked for'] });
      else if (!/^[A-Za-z0-9_-]{1,40}$/.test(part.key) || part.key === WHOLE) leftOut.push({ label, key: part.key, problems: ['Its key is not a short name of letters, numbers and dashes'] });
      else if (parts.has(part.key)) leftOut.push({ label, key: part.key, problems: ['Another part has the same key'] });
      else if (parts.size >= MOST_PARTS) leftOut.push({ label, key: part.key, problems: [`At most ${MOST_PARTS} parts are read from one document`] });
      else parts.set(part.key, { part, type: t });
    }
    // Leaving one part out may leave another with nothing it belongs to, so they are checked until none falls.
    const read = new Map<string, RawPart>();
    for (let before = -1; before !== parts.size; ) {
      before = parts.size;
      read.clear();
      dropped = [];
      for (const [key, { part, type: t }] of [...parts]) {
        const { fields: shape, links } = shapes.get(t)!;
        const fields = shape.map((f) => (links.has(f.property) ? { ...f, choices: [...parts].filter(([k, x]) => k !== key && links.get(f.property)!.includes(x.type)).map(([k]) => ({ value: PART + k, label: k })) } : f));
        const asPart = (v: string) => v.trim().split(/[\s,]+/).map((k) => PART + encodeURIComponent(k));
        const said = given(fields, part.values.map((v) => (fields.some((f) => f.name === v.field && links.has(f.property)) ? { ...v, value: asPart(v.value).join(' ') } : v)));
        // What does not pass is left out alone where the part stands without it; without what it needs, the part goes too.
        const problems: string[] = [];
        for (const [name, value] of Object.entries(said)) {
          const field = fields.find((f) => f.name === name);
          if (field && links.has(field.property)) {
            const there = value.split(' ').filter((v) => field.choices!.some((c) => c.value === v));
            if (there.length === value.split(' ').length && (field.many || there.length === 1)) continue;
            problems.push(`${capital(field.label)} names a part that is not there`);
            if (field.many && there.length) said[name] = there.join(' ');
            else delete said[name];
            continue;
          }
          const one = checked(fields, { [name]: value });
          if (!Array.isArray(one)) continue;
          problems.push(...one);
          delete said[name];
        }
        const missing = fields.filter((f) => f.required && !said[f.name]?.trim()).map((f) => `${capital(f.label)} is required`);
        const result = missing.length ? missing : checked(fields, said);
        if (Array.isArray(result)) {
          leftOut.push({ ...named(t, part), problems: [...problems, ...result] });
          parts.delete(key);
          continue;
        }
        if (problems.length) dropped.push({ ...named(t, part), problems });
        const parent = this.parentLinkOf(t)!;
        const raw = [...result].flatMap(([f, v]) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).map((one): RawValue =>
          links.has(f.property) ? { property: f.property, ref: one.value.slice(PART.length) } : one.termType === 'Literal' ? { property: f.property, text: one.value, datatype: one.datatype.value } : { property: f.property, iri: one.value }));
        if (!links.has(parent.property)) raw.push({ property: parent.property, ref: WHOLE });
        const page = part.page && part.page >= 1 && (!pages || part.page <= pages) ? part.page : undefined;
        read.set(key, { key, type: t, values: raw, ...(page ? { page } : {}) });
      }
    }
    // Together by type, in the order the types were first read, which is the document's.
    const order = [...new Set([...read.values()].map((p) => p.type))];
    return { content: { values, parts: order.flatMap((t) => [...read.values()].filter((p) => p.type === t)) }, leftOut: [...leftOut, ...dropped] };
  }

  /** Keeps what was read from a document, in a graph of its own, for the person who uploaded it (spec 3.3). */
  private keepReading(principal: Principal, type: string, location: string, view: Extract<GivenView, { kind: 'document' }>, content: WholeContent, model: string): Promise<string> {
    return this.enqueue(async () => {
      const n = Number(this.q(`SELECT (COUNT(?x) AS ?n) WHERE { GRAPH ?x { ?x a p:DocumentReading } }`)[0].n) + 1;
      const reading = `${this.dataNamespace}reading/${n}`;
      const at = this.now();
      const g = namedNode(reading);
      const add = (property: string, o: Term) => quad(g, namedNode(property), o, g);
      const quads = [
        add(RDF_TYPE, namedNode(`${NS.p}DocumentReading`)),
        add(`${NS.p}forType`, namedNode(type)),
        add(`${NS.p}draftedFrom`, literal(location)),
        add(`${NS.p}givenName`, literal(view.name)),
        ...(view.pages ? [add(`${NS.p}givenPages`, literal(String(view.pages), namedNode(`${NS.xsd}integer`)))] : []),
        add(`${NS.p}readContent`, literal(JSON.stringify(content))),
        add(`${NS.p}model`, literal(model)),
        add(`${NS.prov}wasAssociatedWith`, namedNode(principal.person)),
        add(`${NS.prov}generatedAtTime`, literal(at.toISOString(), namedNode(`${NS.xsd}dateTime`))),
      ];
      this.options.journal?.append('draft', at, [], quads);
      for (const q of quads) this.graph.store.add(q);
      return reading;
    });
  }

  /** The parts a create begins with (spec 3.3, A whole), without those left out and the links to them. */
  private partsToCreate(principal: Principal, type: string, from: WholeFrom): RawPart[] {
    if (Boolean(from.template) === Boolean(from.reading)) throw new GatewayError(400, ['Begin from a template or a document, one of the two']);
    let parts: RawPart[];
    if (from.template) {
      this.availableStart(principal, type, 'BeginFromTemplate');
      parts = this.templateContent(principal, type, from.template, from.blanks).content.parts;
    } else {
      const r = /^[^<>"\s]+$/.test(from.reading!)
        ? this.q(`SELECT ?content WHERE { GRAPH <${from.reading}> { <${from.reading}> a p:DocumentReading ; p:forType <${type}> ; p:readContent ?content ; prov:wasAssociatedWith <${principal.person}> } }`)[0]
        : undefined;
      if (!r) throw new GatewayError(404, ['No such document reading']);
      parts = (JSON.parse(r.content) as WholeContent).parts;
      const barred = [...new Set(parts.map((p) => p.type))].filter((t) => !this.mayCreate(principal, t));
      if (barred.length) throw new GatewayError(403, barred.map((t) => `Your role cannot create ${this.typeLabels(t).pluralLabel}`));
    }
    const unknown = (from.leftOut ?? []).filter((k) => !parts.some((p) => p.key === k));
    if (unknown.length) throw new GatewayError(400, unknown.map((k) => `There is no part ${k} to leave out`));
    const out = leftOutWith(parts.map((p) => ({ key: p.key, within: this.partWithin(p) })), from.leftOut ?? []);
    return parts.filter((p) => !out.has(p.key)).map((p) => ({ ...p, values: p.values.filter((v) => !('ref' in v) || !out.has(v.ref)) }));
  }

  /** Makes the parts of a new object, each an object with its lifecycles at their first values unless it says otherwise. */
  private createParts(work: Graph, whole: string, parts: RawPart[], changes: Change[]): string[] {
    const made = new Map([[WHOLE, whole]]);
    for (const p of parts) made.set(p.key, this.mint(work, p.type, changes));
    for (const p of parts) {
      const object = made.get(p.key)!;
      this.startLifecycles(work, object, p.type, changes, new Set(p.values.map((v) => v.property)));
      for (const v of p.values) this.set(work, object, v.property, 'text' in v ? literal(v.text, namedNode(v.datatype)) : namedNode('iri' in v ? v.iri : made.get(v.ref)!), changes, false);
    }
    return parts.map((p) => made.get(p.key)!);
  }

  /** Starts each lifecycle of a new object at its first value, except those given one. */
  private startLifecycles(work: Graph, object: string, type: string, changes: Change[], given: Set<string> = new Set()): void {
    for (const { d, first } of this.q(`SELECT ?d ?first WHERE { ?d p:dimensionOf <${type}> ; p:valuesFrom ?s . ?first skos:inScheme ?s ; p:order 1
        FILTER NOT EXISTS { ?d p:chosenOnCreate true } FILTER NOT EXISTS { ?d p:startsEmpty true } }`)) if (!given.has(d)) this.set(work, object, d, namedNode(first), changes, false);
  }

  /** How a new object of a type belongs to a parent: its own link to the parent, or the parent's link to it. */
  private parentLinkFor(type: string, parent: string): { property: string; fromParent: boolean } {
    const parentType = this.typeOf(parent).type;
    const own = this.q(`SELECT ?rel WHERE { ?shape (sh:targetClass|p:describes) <${type}> ; sh:property ?ps . ?ps sh:path ?rel . ?rel p:partOf true .
        { ?ps sh:class <${parentType}> } UNION { ?ps sh:or/rdf:rest*/rdf:first/sh:class <${parentType}> } }`)[0];
    if (own) return { property: own.rel, fromParent: false };
    const theirs = this.q(`SELECT ?rel WHERE { ?shape (sh:targetClass|p:describes) <${parentType}> ; sh:property ?ps . ?ps sh:path ?rel . ?rel p:hasPart true .
        { ?ps sh:class <${type}> } UNION { ?ps sh:or/rdf:rest*/rdf:first/sh:class <${type}> } }`)[0];
    if (theirs) return { property: theirs.rel, fromParent: true };
    throw new GatewayError(400, ['A new object of this type cannot be created inside that object']);
  }

  /** Plans a create on a working copy: the new object, its lifecycles at their first values, and the values given. */
  private async planCreate(principal: Principal, type: string, values: Record<string, string>, parentId?: string, from?: WholeFrom) {
    const form = this.createForm(principal, type, parentId);
    const resolved = this.checkForm(form.fields, values, false);
    const begun = from ? this.partsToCreate(principal, type, from) : [];
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    const created = this.mint(work, type, changes);
    this.startLifecycles(work, created, type, changes);
    for (const [f, v] of resolved) for (const one of v === undefined ? [] : Array.isArray(v) ? v : [v]) this.set(work, created, f.property, one, changes, false);
    // Set from the principal: the principal itself, or its value of a property, such as the organization it is a member of.
    for (const { path, from } of this.q(`SELECT ?path ?from WHERE { ?shape (sh:targetClass|p:describes) <${type}> ; sh:property ?ps . ?ps sh:path ?path . ?path p:setOnCreateFrom ?from }`)) {
      const value = from === `${NS.p}Principal` ? principal.person : this.q(`SELECT ?v WHERE { <${principal.person}> <${from}> ?v }`)[0]?.v;
      if (value) this.set(work, created, path, namedNode(value), changes, false);
    }
    if (form.parent) {
      const link = this.parentLinkFor(type, form.parent.iri);
      if (link.fromParent) this.set(work, form.parent.iri, link.property, namedNode(created), changes, false);
      else this.set(work, created, link.property, namedNode(form.parent.iri), changes, false);
    }
    const parts = this.createParts(work, created, begun, changes);
    // Objects created with each of the type's objects, such as a project's world model (spec 5.3, Created with).
    const alongWith = this.q(`SELECT ?effect WHERE { <${type}> p:createdWith ?effect } ORDER BY ?effect`).map(({ effect }) =>
      this.applyCreation(work, created, effect, new Map(), principal, this.now(), changes),
    );
    if (type === `${NS.p}Holding`) this.grantStatus(work, created, changes);
    this.learnFromVariants(work, changes);
    await this.voidSignings(work, changes);
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work);
    if (problems.length) throw new GatewayError(400, problems);
    return { work, changes, created, alongWith: [...parts, ...alongWith] };
  }

  /**
   * A new holding starts proposed (spec 3.3, Who changes access). It is granted at once unless it widens its holder's
   * access to personal data, which waits for a second Access Steward; agents never grant (the methods say Never).
   */
  private grantStatus(work: Graph, holding: string, changes: Change[]): void {
    const row = this.q(`SELECT ?holder ?held WHERE { <${holding}> p:holder ?holder ; p:holds ?held }`, work)[0];
    if (!row || personalDataWidened(work.store, row.holder, row.held, this.today()).length) return;
    // It starts granted instead: the status it was created with is replaced, not changed, since it never held it.
    const status = `${NS.p}holdingStatus`;
    for (const q of work.store.match(namedNode(holding), namedNode(status), null, defaultGraph()) as oxigraph.Quad[]) work.store.delete(q);
    changes.splice(0, changes.length, ...changes.filter((c) => !(c.subject === holding && c.property === status)));
    this.set(work, holding, status, namedNode(`${NS.p}HoldingStatus-granted`), changes, false);
  }

  /** An object's identifier, such as Holding-21, read from the graph given or the live one. */
  private identifierOf(iri: string, graph?: Graph): string {
    return this.q(`SELECT ?id WHERE { <${iri}> p:identifier ?id }`, graph)[0]?.id ?? iri;
  }

  /** The day before a date, as an ISO date. */
  private static dayBefore(date: string): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }

  /**
   * Changing what a holding grants (spec 3.3, Who changes access): the holder moves to the variant of the role with the
   * permissions checked, made if it does not exist yet, or back to the role, through a new holding that replaces this one
   * from today for the rest of its dates. It is granted at once, ending this one, unless it widens the holder's access to
   * personal data; then it waits for a second Access Steward, and this one stays in force. Returns what it created.
   */
  private moveToVariant(work: Graph, object: string, method: string, inputs: Map<string, Term>, principal: Principal, changes: Change[]): string[] {
    const today = this.today();
    const h = this.q(`SELECT ?holder ?held ?from ?until WHERE { <${object}> p:holder ?holder ; p:holds ?held ; p:heldFrom ?from OPTIONAL { <${object}> p:heldUntil ?until } }`, work)[0];
    if (!h || h.from > today || (h.until && h.until < today)) throw new GatewayError(400, ['Only a holding in force today can be changed']);
    const waiting = this.q(`SELECT ?w WHERE { ?w p:replaces <${object}> ; p:holdingStatus p:HoldingStatus-proposed }`, work)[0]?.w;
    if (waiting) throw new GatewayError(400, [`A change to this holding is already waiting for approval: ${this.identifierOf(waiting)}`]);
    const input = this.q(`SELECT ?input WHERE { <${method}> p:input ?input . ?input p:permissionsAlong ?along }`)[0]?.input;
    const checked = (inputs.get(input)?.value ?? '').split(/\s+/).filter(Boolean);
    const role = this.q(`SELECT ?r WHERE { { <${h.held}> p:variantOf ?r } UNION { <${h.held}> a p:Role BIND(<${h.held}> AS ?r) } }`, work)[0]?.r;
    if (!role) throw new GatewayError(400, ['This holding holds no role whose permissions can be changed']);
    const permissions = changedPermissions(work.store, h.held, checked);
    // What the change leaves must be consistent (spec 3.3, Grants stay consistent).
    const inconsistent = permissionErrors(work.store, 'With this change, the holding', permissions);
    if (inconsistent.length) throw new GatewayError(400, inconsistent);
    const { adds, removes } = differenceTo(work.store, role, permissions);

    // The role itself when nothing differs; else the variant with this difference, made if it does not exist yet.
    const created: string[] = [];
    const target = this.roleOrVariant(work, role, adds, removes, changes, created);
    if (target === h.held) throw new GatewayError(400, ['The change leaves the holding as it is']);

    const next = this.mint(work, `${NS.p}Holding`, changes);
    created.unshift(next);
    this.set(work, next, `${NS.p}holder`, namedNode(h.holder), changes, false);
    this.set(work, next, `${NS.p}holds`, namedNode(target), changes, false);
    this.set(work, next, `${NS.p}heldFrom`, literal(h.from > today ? h.from : today, namedNode(`${NS.xsd}date`)), changes, false);
    if (h.until) this.set(work, next, `${NS.p}heldUntil`, literal(h.until, namedNode(`${NS.xsd}date`)), changes, false);
    this.set(work, next, `${NS.p}grantedBy`, namedNode(principal.person), changes, false);
    this.set(work, next, `${NS.p}replaces`, namedNode(object), changes, false);
    const widens = personalDataWidened(work.store, h.holder, target, today).length > 0;
    this.set(work, next, `${NS.p}holdingStatus`, namedNode(`${NS.p}HoldingStatus-${widens ? 'proposed' : 'granted'}`), changes, false);
    if (!widens) this.endReplaced(work, next, changes);
    return created;
  }

  /**
   * The role itself when nothing differs; else the variant of it with this difference, made if it does not exist yet and
   * added to what was created (spec 3.3, Variants: a variant is identified by its difference).
   */
  private roleOrVariant(work: Graph, role: string, adds: Permissions, removes: Permissions, changes: Change[], created: string[]): string {
    if (isEmpty(adds) && isEmpty(removes)) return role;
    const found = variantWith(work.store, role, adds, removes);
    if (found) return found;
    const target = this.mint(work, `${NS.p}Variant`, changes);
    created.push(target);
    this.set(work, target, `${NS.rdfs}label`, literal(differenceLabel(work.store, role, adds, removes)), changes, false);
    this.set(work, target, `${NS.p}variantOf`, namedNode(role), changes, false);
    for (const [side, p] of [['adds', adds], ['removes', removes]] as const) {
      if (isEmpty(p)) continue;
      const node = `${target}-${side}`;
      this.set(work, target, `${NS.p}${side}`, namedNode(node), changes, false);
      for (const g of grantStatements(p)) this.set(work, node, `${NS.p}${g.predicate}`, namedNode(g.term), changes, false);
    }
    const problems = variantProblems(work.store, target);
    if (problems.length) throw new GatewayError(400, problems);
    return target;
  }

  /**
   * From permissions to roles (spec 3.3, Both directions): matches the permissions entered to the closest canonical roles
   * and proposes a holding of each, the role or its variant with the difference, found or made. When the difference is
   * larger than the template allows, it proposes nothing and records the closest role and how far it is. Returns what it
   * created: the proposals, each followed by any variant made for it.
   */
  private matchToRoles(work: Graph, object: string, method: string, inputs: Map<string, Term>, changes: Change[]): string[] {
    const input = this.q(`SELECT ?input WHERE { <${method}> p:input ?input . ?input p:permissionsForMatch true }`)[0]?.input;
    return this.matchTokens(work, object, (inputs.get(input)?.value ?? '').split(/\s+/).filter(Boolean), changes);
  }

  /** Matches these permissions, as tokens, for a role match: proposes holdings, or records the closest role. */
  private matchTokens(work: Graph, object: string, tokens: string[], changes: Change[]): string[] {
    const given = permissionsFrom(tokens);
    const integer = (n: number) => literal(String(n), namedNode(`${NS.xsd}integer`));
    this.set(work, object, `${NS.p}permissionsGiven`, integer(tokens.length), changes);
    const plan = matchRoles(work.store, given);
    const within = matchWithin(work.store);
    const status = `${NS.p}matchStatus`;
    if (!plan || (within !== undefined && plan.difference > within)) {
      this.set(work, object, status, namedNode(`${NS.p}MatchStatus-tooFar`), changes);
      this.set(work, object, `${NS.p}closestRole`, plan ? namedNode(plan.closest.role) : undefined, changes);
      this.set(work, object, `${NS.p}matchDifference`, plan ? integer(plan.closest.difference) : undefined, changes);
      return [];
    }
    this.set(work, object, status, namedNode(`${NS.p}MatchStatus-matched`), changes);
    this.set(work, object, `${NS.p}closestRole`, namedNode(plan.closest.role), changes);
    this.set(work, object, `${NS.p}matchDifference`, integer(plan.difference), changes);
    const created: string[] = [];
    for (const proposal of plan.proposals) {
      const made: string[] = [];
      const target = this.roleOrVariant(work, proposal.role, proposal.adds, proposal.removes, changes, made);
      const proposed = this.mint(work, `${NS.p}ProposedHolding`, changes);
      created.push(proposed, ...made);
      this.set(work, proposed, `${NS.p}proposalOf`, namedNode(object), changes, false);
      this.set(work, proposed, `${NS.p}proposes`, namedNode(target), changes, false);
      this.set(work, proposed, `${NS.p}proposalDifference`, integer(proposal.difference), changes, false);
      this.set(work, proposed, `${NS.p}proposalStatus`, namedNode(`${NS.p}ProposalStatus-proposed`), changes, false);
    }
    return created;
  }

  /** An input's value by name, trimmed, or empty. */
  private inputNamed(method: string, inputs: Map<string, Term>, name: string): string {
    const input = this.q(`SELECT ?i WHERE { <${method}> p:input ?i . ?i p:inputName "${name}" }`)[0]?.i;
    return (input && inputs.get(input)?.value.trim()) || '';
  }

  /** An outside system's grants, by name, each with what it means here as tokens. */
  private outsideGrants(system: string, graph?: Graph): Map<string, { grant: string; tokens: string[] }> {
    const store = (graph ?? this.graph).store;
    return new Map(this.q(`SELECT ?g ?n WHERE { ?g p:grantOf <${system}> ; p:outsideGrantName ?n }`, graph)
      .map((r) => [r.n, { grant: r.g, tokens: [...permissionTokens(meaningOf(store, r.g))].sort() }]));
  }

  /**
   * Importing an export of an outside system (spec 3.3, Both directions): reads it through the system's adapter, finds each
   * person by email or adds them, and makes one role match per person whose grants are all mapped, with the import's why.
   * A person with a grant not mapped gets no match and is named with it; one whose match still waits is skipped. The
   * export is kept as given when the commit is recorded. Returns the import, then what it made for each person.
   */
  private importGrants(work: Graph, system: string, method: string, inputs: Map<string, Term>, changes: Change[]): string[] {
    const fileInput = this.q(`SELECT ?i WHERE { <${method}> p:input ?i . ?i p:takesFile true }`)[0]?.i;
    const given = JSON.parse(inputs.get(fileInput)?.value ?? '{}') as { name?: string; sha256?: string };
    const file = given.sha256 ? this.givenFiles.get(given.sha256) : undefined;
    if (!file || !given.sha256) throw new GatewayError(400, ['Give the export to import']);
    if (!ask(work.store, `ASK { <${system}> p:outsideAdapter p:OutsideAdapter-grantsExport }`)) throw new GatewayError(400, ['The platform cannot read this outside system yet']);
    let people: ReturnType<typeof readGrantsExport>;
    try {
      people = readGrantsExport(file.text);
    } catch (error) {
      throw new GatewayError(400, [`The export cannot be read: ${error instanceof Error ? error.message : 'unknown'}`]);
    }
    const why = this.inputNamed(method, inputs, 'reason');
    const integer = (n: number) => literal(String(n), namedNode(`${NS.xsd}integer`));
    const mapping = this.outsideGrants(system, work);
    // Who left (spec 3.3, Who left): this import is compared with the system's last import.
    const today = this.today();
    const last = this.q(`SELECT ?i ?id WHERE { ?i a p:GrantsImport ; p:importOf <${system}> ; p:identifier ?id }`, work)
      .sort((a, b) => Number(b.id.split('-').pop()) - Number(a.id.split('-').pop()))[0]?.i;
    const lastListed = new Map<string, { person: string; grants: string; outcome: string }>();
    if (last) {
      for (const r of this.q(`SELECT ?person ?email ?outcome (GROUP_CONCAT(?g; separator="|") AS ?grants) WHERE { ?l p:importedIn <${last}> ; p:importedPerson ?person ; p:importOutcome ?outcome ; p:outsideGrantName ?g .
          ?person p:email ?email FILTER(?outcome != p:ImportOutcome-missing) } GROUP BY ?person ?email ?outcome`, work)) {
        lastListed.set(r.email.trim().toLowerCase(), { person: r.person, grants: r.grants.split('|').sort().join('|'), outcome: r.outcome });
      }
    }
    const listed = new Set(people.map((p) => p.email));
    const missing = [...lastListed].filter(([email]) => !listed.has(email));
    const share = this.q(`SELECT ?s WHERE { ?r p:confirmMissingAbove ?s }`, work)[0]?.s;
    const systemName = this.q(`SELECT ?n WHERE { <${system}> p:outsideSystemName ?n }`, work)[0]?.n ?? 'the system';
    if (share !== undefined && lastListed.size && missing.length / lastListed.size > Number(share) && this.inputNamed(method, inputs, 'missing') !== `${NS.p}ImportConfirmation-many`) {
      throw new GatewayError(400, [`This export leaves out ${missing.length} of the ${lastListed.size} people ${systemName}'s last import listed. If they have left, go ahead even if many people are missing.`]);
    }
    const imported = this.mint(work, `${NS.p}GrantsImport`, changes);
    const created = [imported];
    const setOn = (s: string, property: string, value: Term) => this.set(work, s, `${NS.p}${property}`, value, changes, false);
    setOn(imported, 'importOf', namedNode(system));
    setOn(imported, 'exportName', literal(file.name));
    setOn(imported, 'exportChecksum', literal(given.sha256));
    setOn(imported, 'exportLocation', literal(exportLocation(given.sha256, file.name)));
    let added = 0;
    let made = 0;
    let stopped = 0;
    const byEmail = new Map(this.q(`SELECT ?p ?e WHERE { ?p a p:Person ; p:email ?e }`, work).map((r) => [r.e.trim().toLowerCase(), r.p]));
    for (const row of people) {
      let person = byEmail.get(row.email);
      if (!person) {
        // A person the graph does not hold is added: holding no role, they can do nothing (spec 3.3, Both directions).
        const slug = row.email.split('@')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'person';
        person = `${this.dataNamespace}person-${slug}`;
        for (let n = 2; ask(work.store, `ASK { <${person}> ?p ?o }`); n++) person = `${this.dataNamespace}person-${slug}-${n}`;
        this.set(work, person, RDF_TYPE, namedNode(`${NS.p}Person`), changes, false);
        this.set(work, person, `${NS.rdfs}label`, literal(row.name || row.email), changes, false);
        this.set(work, person, `${NS.p}email`, literal(row.email), changes, false);
        byEmail.set(row.email, person);
        created.push(person);
        added++;
      }
      const line = this.mint(work, `${NS.p}ImportedPerson`, changes);
      created.push(line);
      setOn(line, 'importedIn', namedNode(imported));
      setOn(line, 'importedPerson', namedNode(person));
      for (const g of row.grants) setOn(line, 'outsideGrantName', literal(g));
      const unmapped = row.grants.filter((g) => !mapping.has(g));
      const waiting = this.q(`SELECT ?m WHERE { ?m a p:RoleMatch ; p:matchFor <${person}> ; p:matchStatus ?s .
          FILTER(?s = p:MatchStatus-waiting || EXISTS { ?x p:proposalOf ?m ; p:proposalStatus p:ProposalStatus-proposed }) } LIMIT 1`, work)[0]?.m;
      if (unmapped.length) {
        stopped++;
        for (const g of unmapped) setOn(line, 'grantNotMapped', literal(g));
        setOn(line, 'importOutcome', namedNode(`${NS.p}ImportOutcome-notMapped`));
      } else if (waiting) {
        setOn(line, 'importedMatch', namedNode(waiting));
        setOn(line, 'importOutcome', namedNode(`${NS.p}ImportOutcome-matchWaiting`));
      } else if (
        lastListed.get(row.email)?.grants === [...row.grants].sort().join('|') &&
        [`${NS.p}ImportOutcome-matchMade`, `${NS.p}ImportOutcome-matchWaiting`, `${NS.p}ImportOutcome-unchanged`].includes(lastListed.get(row.email)!.outcome)
      ) {
        // Listed by the last import with the same grants: unchanged, so skipped.
        setOn(line, 'importOutcome', namedNode(`${NS.p}ImportOutcome-unchanged`));
      } else {
        const match = this.mint(work, `${NS.p}RoleMatch`, changes);
        created.push(match);
        setOn(match, 'matchFor', namedNode(person));
        setOn(match, 'matchReason', literal(why));
        setOn(match, 'fromImport', namedNode(imported));
        const tokens = [...new Set(row.grants.flatMap((g) => mapping.get(g)!.tokens))];
        const inconsistent = permissionErrors(work.store, `${row.name || row.email}'s grants together`, permissionsFrom(tokens));
        if (inconsistent.length) throw new GatewayError(400, inconsistent);
        created.push(...this.matchTokens(work, match, tokens, changes));
        setOn(line, 'importedMatch', namedNode(match));
        setOn(line, 'importOutcome', namedNode(`${NS.p}ImportOutcome-matchMade`));
        made++;
      }
    }
    // Each person no longer listed: their holdings that came from the system are proposed for ending, the others shown,
    // and their proposals not yet granted set aside, since granting one would give access to someone no longer listed.
    let endings = 0;
    for (const [, gone] of missing) {
      const line = this.mint(work, `${NS.p}ImportedPerson`, changes);
      created.push(line);
      setOn(line, 'importedIn', namedNode(imported));
      setOn(line, 'importedPerson', namedNode(gone.person));
      for (const g of gone.grants.split('|')) setOn(line, 'outsideGrantName', literal(g));
      setOn(line, 'importOutcome', namedNode(`${NS.p}ImportOutcome-missing`));
      const inForce = `?h p:holder <${gone.person}> ; p:holdingStatus ?s FILTER(?s IN (p:HoldingStatus-granted, p:HoldingStatus-proposed))
          OPTIONAL { ?h p:heldUntil ?until } FILTER(!BOUND(?until) || ?until >= "${today}"^^xsd:date)`;
      const fromSystem = `EXISTS { ?ph p:grantedAs ?h ; p:proposalOf/p:fromImport/p:importOf <${system}> }`;
      for (const { h } of this.q(`SELECT DISTINCT ?h WHERE { ${inForce} FILTER(${fromSystem})
          FILTER NOT EXISTS { ?e p:endingOf ?h ; p:endingStatus p:EndingStatus-proposed } } ORDER BY ?h`, work)) {
        const ending = this.mint(work, `${NS.p}ProposedEnding`, changes);
        created.push(ending);
        setOn(ending, 'endingIn', namedNode(imported));
        setOn(ending, 'endingOf', namedNode(h));
        setOn(ending, 'endingFor', namedNode(gone.person));
        setOn(ending, 'endingStatus', namedNode(`${NS.p}EndingStatus-proposed`));
        endings++;
      }
      for (const { h } of this.q(`SELECT DISTINCT ?h WHERE { ${inForce} FILTER(!${fromSystem}) } ORDER BY ?h`, work)) setOn(line, 'otherHolding', namedNode(h));
      for (const { x } of this.q(`SELECT ?x WHERE { ?x p:proposalOf/p:matchFor <${gone.person}> ; p:proposalStatus p:ProposalStatus-proposed }`, work)) {
        this.set(work, x, `${NS.p}proposalStatus`, namedNode(`${NS.p}ProposalStatus-setAside`), changes);
        this.set(work, x, `${NS.p}setAsideReason`, literal(`No longer listed by ${systemName}: ${why}`), changes);
      }
    }
    setOn(imported, 'peopleMissing', integer(missing.length));
    setOn(imported, 'endingsProposed', integer(endings));
    setOn(imported, 'peopleRead', integer(people.length));
    setOn(imported, 'peopleAdded', integer(added));
    setOn(imported, 'matchesMade', integer(made));
    setOn(imported, 'peopleStopped', integer(stopped));
    return created;
  }

  /**
   * Map a grant (spec 3.3, Both directions; 3.7): drafts and proposes a change set with one operation, map an outside
   * grant, for an owner who did not draft it to approve and apply. Refused when the grant already means exactly that.
   */
  private draftGrantMapping(work: Graph, system: string, method: string, inputs: Map<string, Term>, changes: Change[]): string[] {
    const name = this.inputNamed(method, inputs, 'grant');
    const tokens = [...new Set(this.inputNamed(method, inputs, 'permissions').split(/\s+/).filter(Boolean))].sort();
    const why = this.inputNamed(method, inputs, 'reason');
    if (!name) throw new GatewayError(400, ['Name the grant as the outside system names it']);
    const now = this.outsideGrants(system, work).get(name);
    if (now && now.tokens.join(' ') === tokens.join(' ')) throw new GatewayError(400, [`${name} already means exactly these permissions`]);
    const systemName = this.q(`SELECT ?n WHERE { <${system}> p:outsideSystemName ?n }`, work)[0]?.n ?? this.identifierOf(system, work);
    const changeSet = this.mint(work, `${NS.p}ChangeSet`, changes);
    this.set(work, changeSet, `${NS.p}changeSetStatus`, namedNode(`${NS.p}ChangeSetStatus-proposed`), changes, false);
    const count = `${tokens.length} permission${tokens.length === 1 ? '' : 's'}`;
    const summary = `${now ? 'Map again' : 'Map'} "${name}" of ${systemName} to ${count}${why ? `: ${why.replace(/[.\s]+$/, '')}` : ''}.`;
    this.set(work, changeSet, `${NS.p}changeSummary`, literal(summary), changes, false);
    const op = this.mint(work, `${NS.p}Operation`, changes);
    this.set(work, op, `${NS.p}operationOf`, namedNode(changeSet), changes, false);
    this.set(work, op, `${NS.p}operationKind`, namedNode(`${NS.p}OperationKind-mapOutsideGrant`), changes, false);
    this.set(work, op, `${NS.p}onSystem`, namedNode(system), changes, false);
    this.set(work, op, `${NS.p}outsideGrantName`, literal(name), changes, false);
    this.set(work, op, `${NS.p}mapsTo`, literal(tokens.join(' ')), changes, false);
    return [changeSet, op];
  }

  /**
   * Map an outside grant (spec 3.7): the grant of the outside system with this name now means these permissions, made if
   * it does not exist yet. Written as statements, so rolling back takes them away again.
   */
  /**
   * Ends a proposed ending's holding (spec 3.3, Who left), with its last day and why, as ending a holding does: at once,
   * never waiting, since it only narrows access. A holding already ended, or a last day before it began, is refused.
   */
  private endProposed(work: Graph, object: string, method: string, inputs: Map<string, Term>, changes: Change[]): void {
    const h = this.q(`SELECT ?h ?from ?until ?s WHERE { <${object}> p:endingOf ?h . ?h p:heldFrom ?from ; p:holdingStatus ?s OPTIONAL { ?h p:heldUntil ?until } }`, work)[0];
    if (!h) throw new GatewayError(400, ['This proposed ending names no holding']);
    const lastDay = this.inputNamed(method, inputs, 'lastDay');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastDay)) throw new GatewayError(400, ['Last day: give a date']);
    if (![`${NS.p}HoldingStatus-granted`, `${NS.p}HoldingStatus-proposed`].includes(h.s) || (h.until && h.until < this.today())) {
      throw new GatewayError(400, ['The holding has already ended']);
    }
    if (lastDay < h.from) throw new GatewayError(400, [`Last day: the holding began on ${h.from}`]);
    this.set(work, h.h, `${NS.p}heldUntil`, literal(lastDay, namedNode(`${NS.xsd}date`)), changes);
    this.set(work, h.h, `${NS.p}endReason`, literal(this.inputNamed(method, inputs, 'reason')), changes);
  }

  private mapOutsideGrant(work: Graph, system: string, name: string, tokens: string[], changes: Change[]): void {
    const now = this.outsideGrants(system, work).get(name);
    let grant = now?.grant;
    if (!grant) {
      grant = this.mint(work, `${NS.p}OutsideGrant`, changes);
      this.addStatement(work, grant, `${NS.p}grantOf`, namedNode(system), changes);
      this.addStatement(work, grant, `${NS.p}outsideGrantName`, literal(name), changes);
    }
    const node = this.q(`SELECT ?m WHERE { <${grant}> p:means ?m }`, work)[0]?.m ?? `${grant}-means`;
    this.addStatement(work, grant, `${NS.p}means`, namedNode(node), changes);
    for (const q of work.store.match(namedNode(node), null, null, defaultGraph()) as oxigraph.Quad[]) this.removeStatement(work, node, q.predicate.value, q.object as Term, changes);
    const statements = grantStatements(permissionsFrom(tokens));
    // Named by how many permissions it holds, so a preview or a grant's page reads it as a value.
    this.addStatement(work, node, `${NS.rdfs}label`, literal(`${statements.length} ${statements.length === 1 ? 'permission' : 'permissions'}`), changes);
    for (const g of statements) this.addStatement(work, node, `${NS.p}${g.predicate}`, namedNode(g.term), changes);
  }

  /**
   * Grants a proposed holding (spec 3.3, Both directions) to the person matched, as a new holding granted by the principal,
   * proposed until its dates and why are recorded and its status is set under the usual rules. A person holds a role at
   * most once, as itself or one of its variants, so a role they hold, or wait for, is refused. Returns the new holding.
   */
  private grantProposed(work: Graph, object: string, principal: Principal, changes: Change[]): string {
    const today = this.today();
    const row = this.q(`SELECT ?person ?held WHERE { <${object}> p:proposalOf/p:matchFor ?person ; p:proposes ?held }`, work)[0];
    if (!row) throw new GatewayError(400, ['This proposal names no person or role']);
    const role = this.q(`SELECT ?r WHERE { { <${row.held}> p:variantOf ?r } UNION { <${row.held}> a p:Role BIND(<${row.held}> AS ?r) } }`, work)[0]?.r ?? row.held;
    const already = this.q(`SELECT ?g WHERE { ?g a p:Holding ; p:holder <${row.person}> ; p:holds ?h ; p:holdingStatus ?s .
        { ?h p:variantOf <${role}> } UNION { ?g p:holds <${role}> }
        FILTER(?s IN (p:HoldingStatus-granted, p:HoldingStatus-proposed)) OPTIONAL { ?g p:heldUntil ?until } FILTER(!BOUND(?until) || ?until >= "${today}"^^xsd:date) } LIMIT 1`, work)[0]?.g;
    if (already) {
      const name = (iri: string) => this.q(`SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`, work)[0]?.l ?? iri;
      throw new GatewayError(400, [`${name(row.person)} already holds ${name(role)}, or waits for it, through ${this.identifierOf(already, work)}: a person holds a role at most once`]);
    }
    const next = this.mint(work, `${NS.p}Holding`, changes);
    this.set(work, next, `${NS.p}holder`, namedNode(row.person), changes, false);
    this.set(work, next, `${NS.p}holds`, namedNode(row.held), changes, false);
    this.set(work, next, `${NS.p}grantedBy`, namedNode(principal.person), changes, false);
    this.set(work, next, `${NS.p}holdingStatus`, namedNode(`${NS.p}HoldingStatus-proposed`), changes, false);
    this.set(work, object, `${NS.p}grantedAs`, namedNode(next), changes, false);
    return next;
  }

  /**
   * A holding granted in place of another ends that one (spec 3.3, Changing what a holding grants): yesterday, or, if it
   * had not begun before today, by marking it replaced, so it never grants anything. The new one begins today at the
   * earliest, so no day reads as held through both.
   */
  private endReplaced(work: Graph, holding: string, changes: Change[]): void {
    const today = this.today();
    const r = this.q(`SELECT ?old ?from ?until ?status ?nextFrom WHERE { <${holding}> p:replaces ?old ; p:heldFrom ?nextFrom . ?old p:heldFrom ?from ; p:holdingStatus ?status
        OPTIONAL { ?old p:heldUntil ?until } }`, work)[0];
    if (!r) return;
    if (r.status !== `${NS.p}HoldingStatus-granted` || (r.until && r.until < today)) {
      throw new GatewayError(400, ['The holding this change replaces is no longer in force, so the change cannot be granted']);
    }
    if (r.nextFrom < today) this.set(work, holding, `${NS.p}heldFrom`, literal(today, namedNode(`${NS.xsd}date`)), changes);
    if (r.from < today) {
      this.set(work, r.old, `${NS.p}heldUntil`, literal(Gateway.dayBefore(today), namedNode(`${NS.xsd}date`)), changes);
      this.set(work, r.old, `${NS.p}endReason`, literal(`Replaced by ${this.identifierOf(holding, work)}, which changes what it grants`), changes);
    } else {
      this.set(work, r.old, `${NS.p}holdingStatus`, namedNode(`${NS.p}HoldingStatus-replaced`), changes);
    }
  }

  // ---------------------------------------------------------------- learning from variants (spec 3.3)

  /**
   * Learning from variants (spec 3.3): brings the suggestions up to date with the holdings in the working copy, in the
   * commit that changed them. Each variant in use is suggested for the first rule it meets; an open suggestion it no
   * longer meets is withdrawn, and its counts are kept current. A suggestion decided for a variant and kind is not raised
   * again until more people hold the variant than when it was decided. Nothing is raised when the template sets no rules.
   */
  private learnFromVariants(work: Graph, changes: Change[], force = false): void {
    // A suggestion a person accepted or dismissed in this commit closes today.
    for (const c of changes.filter((x) => x.property === `${NS.p}suggestionStatus` && x.newValue && x.newValue.value !== `${NS.p}SuggestionStatus-open`)) {
      if (!this.q(`SELECT ?d WHERE { <${c.subject}> p:closedOn ?d }`, work).length) this.set(work, c.subject, `${NS.p}closedOn`, literal(this.today(), namedNode(`${NS.xsd}date`)), changes);
    }
    if (!force && !changes.some((c) => ask(work.store, `ASK { <${c.subject}> a p:Holding }`))) return;
    const rules = variantRules(work.store);
    if (!rules) return;
    const today = this.today();
    const date = literal(today, namedNode(`${NS.xsd}date`));
    const integer = (n: number) => literal(String(n), namedNode(`${NS.xsd}integer`));
    const keep = (subject: string, property: string, value: Term | undefined) => {
      const now = this.q(`SELECT ?v WHERE { <${subject}> <${property}> ?v }`, work)[0]?.v;
      if (now !== value?.value) this.set(work, subject, property, value, changes);
    };
    const status = `${NS.p}suggestionStatus`;
    const close = (suggestion: string) => {
      this.set(work, suggestion, status, namedNode(`${NS.p}SuggestionStatus-withdrawn`), changes);
      this.set(work, suggestion, `${NS.p}closedOn`, date, changes);
    };
    // A variant merged into its role is held by nobody, so nothing about it is open any more.
    for (const { s } of this.q(`SELECT ?s WHERE { ?s a p:AccessSuggestion ; p:suggestionStatus p:SuggestionStatus-open ; p:aboutVariant/p:mergedInto ?r }`, work)) close(s);
    for (const { r: role } of this.q(`SELECT DISTINCT ?r WHERE { ?v a p:Variant ; p:variantOf ?r } ORDER BY ?r`, work)) {
      for (const c of variantCounts(work.store, role, today, rules)) {
        const kind = c.kind ? `${NS.p}SuggestionKind-${c.kind}` : undefined;
        const open = this.q(`SELECT ?s ?kind WHERE { ?s a p:AccessSuggestion ; p:aboutVariant <${c.variant}> ; p:suggestionStatus p:SuggestionStatus-open ; p:suggestionKind ?kind }`, work);
        for (const o of open) {
          if (o.kind !== kind) close(o.s);
          else {
            keep(o.s, `${NS.p}variantHolders`, integer(c.holders));
            keep(o.s, `${NS.p}roleHolders`, integer(c.roleHolders));
            keep(o.s, `${NS.p}holdersBefore`, c.kind === 'growing' && c.before !== undefined ? integer(c.before) : undefined);
          }
        }
        if (!kind || open.some((o) => o.kind === kind)) continue;
        const decided = ask(work.store, `ASK { ?s a p:AccessSuggestion ; p:aboutVariant <${c.variant}> ; p:suggestionKind <${kind}> ; p:variantHolders ?n ;
            p:suggestionStatus ?st FILTER(?st IN (p:SuggestionStatus-accepted, p:SuggestionStatus-dismissed) && ?n >= ${c.holders}) }`);
        if (decided) continue;
        const suggestion = this.mint(work, `${NS.p}AccessSuggestion`, changes);
        this.set(work, suggestion, `${NS.p}suggestionKind`, namedNode(kind), changes, false);
        this.set(work, suggestion, status, namedNode(`${NS.p}SuggestionStatus-open`), changes, false);
        this.set(work, suggestion, `${NS.p}aboutVariant`, namedNode(c.variant), changes, false);
        this.set(work, suggestion, `${NS.p}aboutRole`, namedNode(role), changes, false);
        this.set(work, suggestion, `${NS.p}variantHolders`, integer(c.holders), changes, false);
        this.set(work, suggestion, `${NS.p}roleHolders`, integer(c.roleHolders), changes, false);
        if (c.kind === 'growing' && c.before !== undefined) this.set(work, suggestion, `${NS.p}holdersBefore`, integer(c.before), changes, false);
        this.set(work, suggestion, `${NS.p}raisedOn`, date, changes, false);
      }
    }
  }

  /**
   * Make it the default (spec 3.3, Learning from variants): drafts a change set with one operation, change a role's
   * defaults to the suggestion's variant, and proposes it for the role's owner. Returns the change set and its operation.
   */
  private draftDefaultChange(work: Graph, suggestion: string, method: string, inputs: Map<string, Term>, changes: Change[]): string[] {
    const s = this.q(`SELECT ?v ?r WHERE { <${suggestion}> p:aboutVariant ?v ; p:aboutRole ?r }`, work)[0];
    if (!s) throw new GatewayError(400, ['The suggestion names no variant']);
    const label = (iri: string) => this.q(`SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`, work)[0]?.l ?? iri;
    const reasonInput = this.q(`SELECT ?i WHERE { <${method}> p:input ?i . ?i p:inputName "reason" }`)[0]?.i;
    const why = (reasonInput && inputs.get(reasonInput)?.value.trim()) || '';
    const changeSet = this.mint(work, `${NS.p}ChangeSet`, changes);
    this.set(work, changeSet, `${NS.p}changeSetStatus`, namedNode(`${NS.p}ChangeSetStatus-proposed`), changes, false);
    const summary = `Make "${label(s.v)}" the defaults of ${label(s.r)}, from ${this.identifierOf(suggestion, work)}${why ? `: ${why.replace(/[.\s]+$/, '')}` : ''}.`;
    this.set(work, changeSet, `${NS.p}changeSummary`, literal(summary), changes, false);
    const op = this.mint(work, `${NS.p}Operation`, changes);
    this.set(work, op, `${NS.p}operationOf`, namedNode(changeSet), changes, false);
    this.set(work, op, `${NS.p}operationKind`, namedNode(`${NS.p}OperationKind-changeDefaults`), changes, false);
    this.set(work, op, `${NS.p}onRole`, namedNode(s.r), changes, false);
    this.set(work, op, `${NS.p}fromVariant`, namedNode(s.v), changes, false);
    this.set(work, suggestion, `${NS.p}draftedChangeSet`, namedNode(changeSet), changes, false);
    return [changeSet, op];
  }

  /**
   * Change a role's defaults (spec 3.3, Learning from variants; 3.7): the variant's permissions become the role's, and
   * nobody's access changes. Every variant of the role keeps its permissions, its difference worked out again; the one
   * whose difference is now empty merges into the role, and its holdings hold the role; the role's own holdings move to the
   * variant that undoes the change, made if needed. Holdings are repointed in place, since each reads the same permissions
   * on every day as before. A variant labelled by its difference is labelled again.
   */
  private changeDefaults(work: Graph, role: string, variant: string, changes: Change[]): void {
    const store = work.store;
    const q = (query: string) => this.q(query, work);
    const label = (iri: string) => q(`SELECT ?l WHERE { <${iri}> rdfs:label ?l } LIMIT 1`)[0]?.l ?? iri;
    if (!ask(store, `ASK { <${variant}> p:variantOf <${role}> FILTER NOT EXISTS { <${variant}> p:mergedInto ?m } }`)) {
      throw new GatewayError(400, [`${label(variant)} is not a variant of ${label(role)} in use`]);
    }
    if (ask(store, `ASK { ?agent p:actsAs <${role}> }`)) throw new GatewayError(400, [`An agent acts as ${label(role)}; its role changes only through the agent's approval`]);
    const P = (x: string) => `${NS.p}${x}`;
    // Before anything changes: what the role, each variant and each holding grant now.
    const before = rolePermissions(store, role);
    const target = variantPermissions(store, variant);
    const variants = q(`SELECT ?v ?l WHERE { ?v a p:Variant ; p:variantOf <${role}> ; rdfs:label ?l FILTER NOT EXISTS { ?v p:mergedInto ?m } } ORDER BY ?v`).map((r) => {
      const d = differenceOf(store, r.v);
      return { iri: r.v, permissions: variantPermissions(store, r.v), autoLabel: r.l === differenceLabel(store, role, d.adds, d.removes) };
    });
    const ofRole = q(`SELECT ?h WHERE { ?h a p:Holding ; p:holds <${role}> } ORDER BY ?h`).map((r) => r.h);
    const repoint = (holding: string, from: string, to: string) => {
      this.removeStatement(work, holding, P('holds'), namedNode(from), changes);
      this.addStatement(work, holding, P('holds'), namedNode(to), changes);
    };

    // The role's grants, layer by layer, become the variant's.
    const layers = [['run', 'mayRun'], ['create', 'mayCreate'], ['edit', 'mayEdit'], ['see', 'maySee'], ['notSee', 'mayNotSee']] as const;
    for (const [layer, grant] of layers) {
      for (const x of before[layer]) if (!target[layer].has(x)) this.removeStatement(work, role, P(grant), namedNode(x), changes);
      for (const x of target[layer]) if (!before[layer].has(x)) this.addStatement(work, role, P(grant), namedNode(x), changes);
    }
    // Access: a type gained is named, unless it was only left out of a shorthand; a type lost is unnamed, or left out.
    for (const t of target.access) {
      if (before.access.has(t)) continue;
      this.removeStatement(work, role, P('mayNotAccess'), namedNode(t), changes);
      if (!accessibleTypes(store, role).has(t)) this.addStatement(work, role, P('mayAccess'), namedNode(t), changes);
    }
    for (const t of before.access) {
      if (target.access.has(t)) continue;
      this.removeStatement(work, role, P('mayAccess'), namedNode(t), changes);
      if (accessibleTypes(store, role).has(t)) this.addStatement(work, role, P('mayNotAccess'), namedNode(t), changes);
    }
    const reached = accessibleTypes(store, role);
    if (reached.size !== target.access.size || [...target.access].some((t) => !reached.has(t))) {
      throw new GatewayError(400, [`${label(role)} cannot be written to reach exactly what ${label(variant)} reaches`]);
    }

    // Each variant keeps its permissions: its difference is worked out again against the new defaults.
    for (const v of variants) {
      const { adds, removes } = differenceTo(store, role, v.permissions);
      if (isEmpty(adds) && isEmpty(removes)) {
        this.addStatement(work, v.iri, P('mergedInto'), namedNode(role), changes);
        for (const { h } of q(`SELECT ?h WHERE { ?h a p:Holding ; p:holds <${v.iri}> } ORDER BY ?h`)) repoint(h, v.iri, role);
        continue;
      }
      for (const [side, p] of [['adds', adds], ['removes', removes]] as const) {
        const nodes = q(`SELECT ?n WHERE { <${v.iri}> p:${side} ?n } ORDER BY ?n`).map((r) => r.n);
        if (nodes.some((n) => !/^[a-z]+:/i.test(n))) throw new GatewayError(400, [`${label(v.iri)} writes its difference on an unnamed node, so it cannot be worked out again`]);
        for (const n of nodes) {
          for (const g of q(`SELECT ?p ?o WHERE { <${n}> ?p ?o FILTER(?p IN (p:mayAccess, p:mayRun, p:mayCreate, p:mayEdit, p:maySee, p:mayNotSee)) }`)) {
            this.removeStatement(work, n, g.p, namedNode(g.o), changes);
          }
        }
        if (isEmpty(p)) {
          for (const n of nodes) this.removeStatement(work, v.iri, P(side), namedNode(n), changes);
          continue;
        }
        const node = nodes[0] ?? `${v.iri}-${side}`;
        for (const n of nodes.slice(1)) this.removeStatement(work, v.iri, P(side), namedNode(n), changes);
        this.addStatement(work, v.iri, P(side), namedNode(node), changes);
        for (const g of grantStatements(p)) this.addStatement(work, node, P(g.predicate), namedNode(g.term), changes);
      }
      if (v.autoLabel) this.set(work, v.iri, `${NS.rdfs}label`, literal(differenceLabel(store, role, adds, removes)), changes);
      const problems = variantProblems(store, v.iri);
      if (problems.length) throw new GatewayError(400, problems);
    }

    // The role's own holders keep what they had: they move to the variant that undoes the change.
    if (ofRole.length) {
      const { adds, removes } = differenceTo(store, role, before);
      let undo = variantWith(store, role, adds, removes);
      if (!undo) {
        undo = this.mint(work, `${NS.p}Variant`, changes);
        this.set(work, undo, `${NS.rdfs}label`, literal(differenceLabel(store, role, adds, removes)), changes, false);
        this.set(work, undo, P('variantOf'), namedNode(role), changes, false);
        for (const [side, p] of [['adds', adds], ['removes', removes]] as const) {
          if (isEmpty(p)) continue;
          const node = `${undo}-${side}`;
          this.set(work, undo, P(side), namedNode(node), changes, false);
          for (const g of grantStatements(p)) this.set(work, node, P(g.predicate), namedNode(g.term), changes, false);
        }
        const problems = variantProblems(store, undo);
        if (problems.length) throw new GatewayError(400, problems);
      }
      for (const h of ofRole) repoint(h, role, undo);
    }
    const inconsistent = permissionErrors(store, label(role), rolePermissions(store, role));
    if (inconsistent.length) throw new GatewayError(400, inconsistent);
  }

  /** Why an object cannot be edited now: no permission, a type that comes only through methods, or a rule that freezes it. */
  async editBlocks(principal: Principal, idOrIri: string): Promise<string[]> {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!this.canRead(principal, type)) return ['Your role cannot read this object'];
    if (ask(this.graph.store, `ASK { <${type}> p:onlyThroughMethods true }`)) return ['Objects of this type change only through their methods'];
    if (!this.effective(principal).editing(type, this.inScope(principal, object)).length) return ['Your role cannot edit objects of this type'];
    const blocks: string[] = [];
    const validator = validatorFor(this.graph);
    for (const { shape, rule, label } of this.q(`SELECT ?shape ?rule ?label WHERE { ?r p:freezes ?shape ; rdfs:label ?rule . OPTIONAL { ?shape rdfs:label ?label } }`)) {
      if (!(await conformanceProblems(this.graph, object, [shape], validator)).length) blocks.push(`${label ?? 'This record'} cannot be edited (${rule}): correct it with a new linked record`);
    }
    return blocks;
  }

  /** The form to edit an object, with its current values (spec 5.3). */
  async editForm(principal: Principal, idOrIri: string): Promise<ObjectForm> {
    const blocks = await this.editBlocks(principal, idOrIri);
    if (blocks.length) throw new GatewayError(403, blocks);
    const object = this.resolveFor(principal, idOrIri);
    const summary = this.summary(object);
    return { mode: 'edit', type: summary.type, typeLabel: summary.typeLabel, object: summary, fields: this.formFields(principal, summary.type, 'edit', object) };
  }

  private async planEdit(principal: Principal, idOrIri: string, values: Record<string, string>) {
    const form = await this.editForm(principal, idOrIri);
    const object = form.object!.iri;
    const resolved = this.checkForm(form.fields, values, true);
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    for (const [f, given] of resolved) {
      // Editing never offers a many-valued link (spec 5.3, Editing).
      const v = Array.isArray(given) ? undefined : given;
      if (Array.isArray(given) || (f.value ?? '') === (v?.value ?? '')) continue;
      this.set(work, object, f.property, v, changes);
    }
    if (!changes.length) throw new GatewayError(400, ['Nothing has changed']);
    this.learnFromVariants(work, changes);
    await this.voidSignings(work, changes);
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work);
    if (problems.length) throw new GatewayError(400, problems);
    return { work, changes, object };
  }

  async previewCreate(principal: Principal, type: string, values: Record<string, string>, parentId?: string, from?: WholeFrom): Promise<Omit<CommitResult, 'commit'>> {
    const { work, changes, created, alongWith } = await this.planCreate(principal, type, values, parentId, from);
    return { changes: changes.map((c) => this.changeView(c, work)), created: [created, ...alongWith], pending: [], pendingDescriptions: [], background: [] };
  }

  async previewEdit(principal: Principal, idOrIri: string, values: Record<string, string>): Promise<Omit<CommitResult, 'commit'>> {
    const { work, changes } = await this.planEdit(principal, idOrIri, values);
    return { changes: changes.map((c) => this.changeView(c, work)), created: [], pending: [], pendingDescriptions: [], background: [] };
  }

  /** Creates an object, with the parts it begins with, as one commit by the platform method Create (spec 5.3; 3.3, A whole). */
  create(principal: Principal, type: string, values: Record<string, string>, parentId?: string, from?: WholeFrom): Promise<CommitResult> {
    return this.enqueue(async () => {
      this.authorize(principal);
      const { work, changes, created, alongWith } = await this.planCreate(principal, type, values, parentId, from);
      const source = from?.template ?? from?.reading;
      return this.commitPlanned(principal, created, `${NS.p}Create`, work, changes, [created, ...alongWith], undefined, source);
    });
  }

  /** Edits an object, as a commit by the platform method Edit (spec 5.3). */
  edit(principal: Principal, idOrIri: string, values: Record<string, string>): Promise<CommitResult> {
    return this.enqueue(async () => {
      this.authorize(principal);
      const { work, changes, object } = await this.planEdit(principal, idOrIri, values);
      return this.commitPlanned(principal, object, `${NS.p}Edit`, work, changes, []);
    });
  }

  /** Records a planned, validated change as a commit: journal first, then the live graph (spec 3.4, steps 6 and 7). */
  private commitPlanned(principal: Principal, object: string, method: string, work: Graph, changes: Change[], created: string[], signed?: { by: string[]; bind: (commit: string) => oxigraph.Quad[] }, startedFrom?: string): CommitResult {
    const at = this.now();
    const commit = `${this.dataNamespace}commit/${this.commitCount + 1}`;
    const record = this.record(commit, principal, object, method, new Map(), changes, created, [], at, undefined, undefined, signed?.by, work);
    if (signed) record.push(...signed.bind(commit));
    if (startedFrom) record.push(quad(namedNode(commit), namedNode(`${NS.p}startedFrom`), namedNode(startedFrom), namedNode(commit)));
    record.push(...this.signingNotices(work, changes, at));
    const removed = changes.filter((c) => c.oldValue).map((c) => quad(namedNode(c.subject), namedNode(c.property), c.oldValue!, defaultGraph()));
    const added = [...changes.filter((c) => c.newValue).map((c) => quad(namedNode(c.subject), namedNode(c.property), c.newValue!, defaultGraph())), ...record];
    this.options.journal?.append('commit', at, removed, added);
    for (const q of removed) this.graph.store.delete(q);
    for (const q of added) this.graph.store.add(q);
    this.graph.dataset = work.dataset;
    this.commitCount++;
    return { commit, changes: changes.map((c) => this.changeView(c, work)), created, pending: [], pendingDescriptions: [], background: [] };
  }

  // ---------------------------------------------------------------- acting on a set (spec 5.4)

  /** Why a set of objects does not qualify for a set method: empty when it does. */
  private async setBlocks(principal: Principal, objects: string[], method: string): Promise<string[]> {
    const m = this.q(`SELECT ?type ?min ?max ?same WHERE { <${method}> a p:Method ; p:onSet true ; p:appliesTo ?type .
        OPTIONAL { <${method}> p:minObjects ?min } OPTIONAL { <${method}> p:maxObjects ?max } OPTIONAL { <${method}> p:sameAlong ?same } }`)[0];
    if (!m) return ['This method does not act on a set'];
    const blocks: string[] = [];
    if (objects.some((o) => !this.capacities(principal, method, o).length)) blocks.push('Your role cannot run this method');
    if (new Set(objects).size !== objects.length) blocks.push('An object is chosen twice');
    if (m.min && objects.length < Number(m.min)) blocks.push(`Choose at least ${m.min}`);
    if (m.max && objects.length > Number(m.max)) blocks.push(`Choose at most ${m.max}`);
    for (const o of objects) {
      if (!ask(this.graph.store, `ASK { <${o}> a <${m.type}> }`)) blocks.push(`${this.summary(o).identifier} is not the right kind of object`);
      else if (!this.canRead(principal, m.type)) blocks.push('Your role cannot read these objects');
    }
    if (m.same) {
      const values = new Set(objects.map((o) => this.q(`SELECT ?v WHERE { <${o}> <${m.same}> ?v }`)[0]?.v ?? ''));
      if (values.size !== 1 || values.has('')) blocks.push(`They do not share the same ${this.q(`SELECT ?l WHERE { <${m.same}> rdfs:label ?l }`)[0]?.l ?? 'parent'}`);
    }
    const preconditions = this.q(`SELECT ?pre WHERE { <${method}> p:precondition ?pre }`).map((r) => r.pre);
    if (!blocks.length) {
      const validator = validatorFor(this.graph);
      for (const o of objects) blocks.push(...(await conformanceProblems(this.graph, o, preconditions, validator)).map((b) => `${this.summary(o).identifier}: ${b}`));
    }
    return [...new Set(blocks)];
  }

  /** The set methods a selection qualifies for (spec 5.4, Acting on a set). */
  async setMethods(principal: Principal, ids: string[]): Promise<SetMethodOption[]> {
    this.authorize(principal);
    const objects = ids.map((id) => this.resolveFor(principal, id));
    if (objects.length < 2) return [];
    const types = new Set(objects.map((o) => this.typeOf(o).type));
    if (types.size !== 1) return [];
    const options: SetMethodOption[] = [];
    for (const { method, label } of this.q(`SELECT ?method ?label WHERE { ?method a p:Method ; p:onSet true ; p:appliesTo <${[...types][0]}> ; rdfs:label ?label } ORDER BY ?label`)) {
      if (!(await this.setBlocks(principal, objects, method)).length) options.push({ method, label, archetype: archetypeOf(this.graph.store, method) });
    }
    return options;
  }

  /** Compose a set method: its inputs, the input that chooses among the set offering the set, and its comparison. */
  async composeSet(principal: Principal, ids: string[], method: string): Promise<MethodComposition> {
    this.authorize(principal);
    const objects = ids.map((id) => this.resolveFor(principal, id));
    const blocks = await this.setBlocks(principal, objects, method);
    if (blocks.length) throw new GatewayError(400, blocks);
    const label = this.q(`SELECT ?l WHERE { <${method}> rdfs:label ?l }`)[0].l;
    const commitLabel = this.q(`SELECT ?c WHERE { <${method}> p:commitLabel ?c }`)[0]?.c;
    const summaries = objects.map((o) => this.summary(o));
    const among = new Set(this.q(`SELECT ?name WHERE { <${method}> p:input ?i . ?i p:amongSet true ; p:inputName ?name }`).map((r) => r.name));
    const inputs: ComposedInput[] = this.inputs(method).map((input) => {
      const base = {
        name: input.name,
        label: input.label,
        ...(input.perObject === 'true' ? { perObject: true } : {}),
        // The floor (spec 5.4): a judgment or a reason is the person's, never pre-filled from a proposal.
        ...(input.judgment === 'true' ? { judgment: true } : {}),
        ...(input.reason === 'true' ? { reason: true } : {}),
      };
      if (among.has(input.name)) return { ...base, kind: 'object', choices: summaries.map((o) => ({ value: o.iri, label: `${o.identifier} · ${o.title}` })) };
      if (input.datatype === `${NS.xsd}anyURI`) return { ...base, kind: 'url' };
      if (input.datatype === `${NS.xsd}decimal` || input.datatype === `${NS.xsd}integer`) return { ...base, kind: 'number' };
      return { ...base, kind: 'text' };
    });
    if (this.inputs(method).some((i) => !among.has(i.name) && !i.datatype)) throw new GatewayError(400, ['A set method takes only the choice among its set and plain values for now']);
    return {
      method,
      label,
      archetype: archetypeOf(this.graph.store, method),
      steps: stepsOf(this.graph.store, method),
      object: summaries[0],
      objects: summaries,
      inputs,
      ...(commitLabel ? { commitLabel } : {}),
      ...(this.comparison(method, objects) ?? {}),
      ...this.skillsOffered(principal, method),
    };
  }

  /** A set method's comparison: for each declared row key, each object's row object, its title and status (spec 5.4). */
  private comparison(method: string, objects: string[]): { comparison: ComparisonView } | undefined {
    const c = this.q(`SELECT ?path ?key ?when ?status WHERE { <${method}> p:comparison ?c . ?c p:rowPath ?path ; p:rowKey ?key .
        OPTIONAL { ?c p:rowWhen ?when } OPTIONAL { ?c p:rowStatus ?status } }`)[0];
    if (!c) return undefined;
    const keys = this.q(`SELECT ?k ?label ?order WHERE { <${c.key}> p:valuesFrom ?s . ?k skos:inScheme ?s ; skos:prefLabel ?label ; p:order ?order } ORDER BY ?order`);
    const byObject = objects.map((o) => {
      const rows = this.q(`SELECT ?row ?key ?status ?statusLabel ?urgency WHERE { <${o}> ${c.path} ?row . ?row <${c.key}> ?key .
          ${c.when ? `?row ?whenDim <${c.when}> .` : ''}
          ${c.status ? `OPTIONAL { ?row <${c.status}> ?status . ?status skos:prefLabel ?statusLabel OPTIONAL { ?status p:urgency ?urgency } }` : ''} }`);
      return new Map(rows.map((r) => [r.key, r]));
    });
    const statusLabel = c.status ? this.q(`SELECT ?l WHERE { <${c.status}> rdfs:label ?l }`)[0]?.l : undefined;
    const rows = keys
      .filter((k) => byObject.some((m) => m.has(k.k)))
      .map((k) => ({
        key: k.k,
        label: k.label[0].toUpperCase() + k.label.slice(1),
        cells: byObject.map((m) => {
          const r = m.get(k.k);
          if (!r) return null;
          const s = this.summary(r.row);
          return { identifier: s.identifier, title: s.title, ...(r.statusLabel ? { status: `${statusLabel}: ${r.statusLabel}` } : {}), ...(Number(r.urgency ?? 0) > 0 ? { urgent: true } : {}) };
        }),
      }));
    return { comparison: { rows } };
  }

  /** The chosen object and the others of a set, from the input that chooses among the set. */
  private async setPlan(principal: Principal, ids: string[], method: string, inputs: Record<string, string>) {
    const objects = ids.map((id) => this.resolveFor(principal, id));
    const blocks = await this.setBlocks(principal, objects, method);
    if (blocks.length) throw new GatewayError(400, blocks);
    const among = this.q(`SELECT ?name ?label WHERE { <${method}> p:input ?i . ?i p:amongSet true ; p:inputName ?name ; rdfs:label ?label }`)[0];
    if (!among) throw new GatewayError(400, ['This set method chooses none of the set']);
    const raw = inputs[among.name];
    if (!raw) throw new GatewayError(400, [`${among.label} is required`]);
    const chosen = this.tryResolve(raw);
    if (!objects.includes(chosen)) throw new GatewayError(400, [`${among.label} must be one of the set`]);
    return { chosen, others: objects.filter((o) => o !== chosen), inputs: { ...inputs, [among.name]: chosen } };
  }

  /** Preview a set method: its effects on the chosen object and on the others (spec 5.4, Acting on a set). */
  async previewSet(principal: Principal, ids: string[], method: string, inputs: Record<string, string> = {}): Promise<Omit<CommitResult, 'commit'>> {
    this.authorize(principal);
    const set = await this.setPlan(principal, ids, method, inputs);
    const { changes, created, pending, work } = await this.plan(principal, set.chosen, method, set.inputs, undefined, set.others);
    return { changes: changes.map((c) => this.changeView(c, work)), created, pending, pendingDescriptions: this.describe_(pending), background: analysisDescriptions(this.graph.store, method) };
  }

  /** Commit a set method once, on the chosen object, with the others named in the same commit (spec 5.4, Acting on a set). */
  commitSet(principal: Principal, ids: string[], method: string, inputs: Record<string, string> = {}, proposal?: string): Promise<CommitResult> {
    return this.enqueue(async () => {
      this.authorize(principal);
      const set = await this.setPlan(principal, ids, method, inputs);
      return this.runCommit(principal, set.chosen, method, set.inputs, undefined, undefined, set.others, proposal);
    });
  }

  /**
   * Commit steps 1 to 5 (spec 3.4) on a working copy: role, inputs, preconditions, effects and validation.
   * Throws with the reasons at the first failure. Nothing reaches the live graph.
   */
  private async plan(principal: Principal, idOrIri: string, method: string, inputs: Record<string, string>, draftText?: string, others: string[] = [], also?: (work: Graph, changes: Change[]) => void, completing?: string) {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!ask(this.graph.store, `ASK { <${method}> a p:Method ; p:appliesTo <${type}> }`)) throw new GatewayError(400, ['This method does not apply to this object']);
    // A set method runs only on a set, through the set requests (spec 5.4, Acting on a set).
    if (!others.length && ask(this.graph.store, `ASK { <${method}> p:onSet true }`)) throw new GatewayError(400, ['This method acts on a set of objects chosen together']);

    // A background method no worker can do is refused before anything else (spec 3.4, Background runs).
    const noWorker = backgroundBlocks(this.graph.store, method);
    if (noWorker.length) throw new GatewayError(400, noWorker);
    // Accepting a draft needs no model: the text is already written. A method that can never be drafted is refused.
    const noDraft = this.draftBlocks(method, false);
    if (noDraft.length) throw new GatewayError(400, noDraft);
    const noRepository = this.publishBlocks(method);
    if (noRepository.length) throw new GatewayError(400, noRepository);

    // 1. One of the principal's holdings may run the method on this object, and on each other object of a set, within its
    // own scope (spec 3.3, Many hats).
    if ([object, ...others].some((o) => !this.capacities(principal, method, o).length)) throw new GatewayError(403, ['Your role cannot run this method']);
    if (this.isAgent(principal) && this.autonomyFor(principal, method) === 'never') throw new GatewayError(403, ['Agents never run this method']);
    if (this.isAgent(principal) && ask(this.graph.store, `ASK { <${method}> p:requiresSignature true }`)) throw new GatewayError(403, ['Only a person can sign. Agents never sign.']);
    const notOwner = this.ownerBlocks(principal, object, method, completing);
    if (notOwner.length) throw new GatewayError(403, notOwner);

    // 2. Every input is present, of the right kind, and meets its constraints.
    const resolvedInputs = await this.checkInputs(principal, object, method, inputs);

    // 3. The object meets every precondition.
    const preconditions = this.q(`SELECT ?pre WHERE { <${method}> p:precondition ?pre }`).map((r) => r.pre);
    const blocks = await conformanceProblems(this.graph, object, preconditions);
    if (blocks.length) throw new GatewayError(400, blocks);

    // 4. Apply the declared effects, to a working copy that readers never see.
    // Only the current state is copied; commit and audit records live in named graphs, which grow with history.
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const at = this.now();
    const changes: Change[] = [];
    const created: string[] = [];
    const pending: string[] = [];
    const granting: string[] = [];
    const publications: Publishing[] = [];
    let refusals: string[] | undefined;
    for (const effect of this.q(`SELECT ?e ?kind WHERE { <${method}> p:effect ?e . ?e a ?kind FILTER(STRSTARTS(STR(?kind), "${NS.p}")) } ORDER BY ?e`)) {
      const kind = effect.kind.slice(NS.p.length);
      // A recombination that is refused stops the effects after it; the commit stands without them (spec 3.1, Effect).
      if (refusals) break;
      if (kind === 'StateChange' && ask(this.graph.store, `ASK { <${effect.e}> p:onOthers true }`)) {
        for (const other of others) this.applyStateChange(work, other, effect.e, resolvedInputs, changes, created, principal);
      } else if (kind === 'StateChange') this.applyStateChange(work, object, effect.e, resolvedInputs, changes, created, principal);
      else if (kind === 'Recombination') {
        const r = await this.applyRecombination(work, object, effect.e, resolvedInputs, principal, at, changes);
        if (r.created) created.push(r.created);
        else refusals = r.refusals;
      } else if (kind === 'Creation') created.push(this.applyCreation(work, object, effect.e, resolvedInputs, principal, at, changes));
      else if (kind === 'Publication') {
        const record = this.applyCreation(work, object, effect.e, resolvedInputs, principal, at, changes);
        created.push(record);
        publications.push(this.publishing(principal, object, record, work, changes));
      }
      else if (kind === 'Link') this.applyLink(work, object, effect.e, resolvedInputs, changes);
      else if (kind === 'Unlink') this.applyUnlink(work, object, effect.e, changes);
      else if (kind === 'DescribedEffect') pending.push(effect.e);
      else if (kind === 'ApplyStructureChange') this.applyStructure(work, object, changes);
      else if (kind === 'ObservationCheck') created.push(...this.checkObservations(work, object, changes));
      else if (kind === 'RollBackStructureChange') this.rollBackStructure(work, object, changes);
      else if (kind === 'MoveToVariant') created.push(...this.moveToVariant(work, object, method, resolvedInputs, principal, changes));
      else if (kind === 'EndReplaced') this.endReplaced(work, object, changes);
      else if (kind === 'DraftDefaultChange') created.push(...this.draftDefaultChange(work, object, method, resolvedInputs, changes));
      else if (kind === 'MatchToRoles') created.push(...this.matchToRoles(work, object, method, resolvedInputs, changes));
      else if (kind === 'ImportGrants') created.push(...this.importGrants(work, object, method, resolvedInputs, changes));
      else if (kind === 'EndProposed') this.endProposed(work, object, method, resolvedInputs, changes);
      else if (kind === 'DraftGrantMapping') created.push(...this.draftGrantMapping(work, object, method, resolvedInputs, changes));
      else if (kind === 'GrantProposed') {
        const granted = this.grantProposed(work, object, principal, changes);
        created.push(granted);
        granting.push(granted);
      }
      else if (kind === 'Drafting') {
        if (draftText === undefined) throw new GatewayError(400, ['This method needs a draft. Ask for one, then accept it.']);
        this.set(work, object, this.draftingOf(method)!.property, literal(draftText), changes);
      }
    }

    // Inputs recorded as properties: on the objects the method created whose shapes have the property, or else on the
    // object itself when its shape has it, or else on every object it created, or else on the object itself.
    for (const { input, property } of this.q(`SELECT ?input ?property WHERE { <${method}> p:input ?input . ?input p:recordedAs ?property }`)) {
      const value = resolvedInputs.get(input);
      if (!value) continue;
      const having = created.filter((c) => ask(work.store, `ASK { <${c}> a ?type . ?shape sh:targetClass ?type ; sh:property/sh:path <${property}> }`));
      const own = ask(work.store, `ASK { <${object}> a ?type . ?shape sh:targetClass ?type ; sh:property/sh:path <${property}> }`);
      for (const target of having.length ? having : own ? [object] : created.length ? created : [object]) this.set(work, target, property, value, changes);
    }
    // A holding granted from a proposal is in force at once unless it widens access to personal data (spec 3.3).
    for (const h of granting) this.grantStatus(work, h, changes);

    // What else the commit changes in the same transaction, such as the agent proposal it confirms.
    also?.(work, changes);

    // Suggestions from the variants people hold are brought up to date in the same commit (spec 3.3, Learning from variants).
    this.learnFromVariants(work, changes, this.changesStructure(method));
    // A change to what a waiting signing request signs voids it, in the same commit (spec 3.3, The notary practice).
    await this.voidSignings(work, changes);

    // 5. Validate the changed copy against every shape. Any violation discards it. A change to the structure brings its
    // own shapes, so it is validated against them; any other commit, against the shapes compiled once.
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work, this.changesStructure(method) ? undefined : this.shapesValidator());
    if (problems.length) {
      freeStore(work.store);
      throw new GatewayError(400, problems);
    }

    return { object, method, resolvedInputs, work, at, changes, created, pending, publications, ...(refusals ? { refusals } : {}) };
  }

  /** Preview a method (spec 3.4): what a commit would change, without saving anything. */
  async preview(principal: Principal, idOrIri: string, method: string, inputs: Record<string, string> = {}): Promise<Omit<CommitResult, 'commit'>> {
    // Confirming an agent's proposal previews the method it proposed, run as the principal (spec 3.4, Outside agents).
    if (this.confirms(method)) {
      const c = await this.proposalToConfirm(principal, idOrIri, method);
      const planned = await this.plan(principal, c.target, c.method, c.inputs, undefined, [], c.confirming);
      const result = {
        changes: this.shownChanges(c.method, planned.changes, planned.work).map((x) => this.changeView(x, planned.work)),
        created: planned.created,
        pending: planned.pending,
        pendingDescriptions: this.describe_(planned.pending),
        background: analysisDescriptions(this.graph.store, c.method),
      };
      freeStore(planned.work.store);
      return result;
    }
    // Signing a request previews the change it holds, as the person who started it makes it (spec 3.3, The notary practice).
    if (this.givesSignature(method)) {
      const r = await this.requestToSign(principal, idOrIri, method);
      const planned = await this.plan({ person: r.startedBy }, r.target, r.method, this.givenOn(r), undefined, [], this.completes(r), r.request);
      const result = {
        changes: this.shownChanges(r.method, planned.changes, planned.work).filter((c) => !this.ofRequest(r, c)).map((c) => this.changeView(c, planned.work)),
        created: planned.created,
        pending: planned.pending,
        pendingDescriptions: this.describe_(planned.pending),
        background: [],
      };
      freeStore(planned.work.store);
      return result;
    }
    const { object, changes, created, pending, work, refusals } = await this.plan(principal, idOrIri, method, inputs);
    // Deciding on a change set shows its impact (spec 3.7): of applying it, or for Roll back, of undoing it.
    const decidesChangeSet = ask(this.graph.store, `ASK { <${object}> a p:ChangeSet FILTER NOT EXISTS { <${method}> p:effect/a p:Creation } }`);
    const rollsBack = ask(this.graph.store, `ASK { <${method}> p:effect/a p:RollBackStructureChange }`);
    const result = {
      changes: this.shownChanges(method, changes, work).map((c) => this.changeView(c, work)),
      created,
      pending,
      pendingDescriptions: this.describe_(pending),
      background: analysisDescriptions(this.graph.store, method),
      ...(refusals ? { refusals } : {}),
      ...(decidesChangeSet ? { impact: await this.structureImpact(object, rollsBack ? 'rollBack' : 'apply') } : {}),
    };
    freeStore(work.store);
    return result;
  }

  private async runCommit(principal: Principal, idOrIri: string, method: string, inputs: Record<string, string>, given?: SignatureGiven, draftGiven?: DraftGiven, others: string[] = [], proposalGiven?: string): Promise<CommitResult> {
    // An outside agent says why, and where the method only proposes, its commit becomes a proposal (spec 3.4, Outside agents).
    if (this.isAgent(principal)) {
      if (draftGiven) throw new GatewayError(403, ['Only a person accepts or discards a draft. Agents may only ask for one.']);
      if (!principal.reason?.trim()) throw new GatewayError(400, ['Give your reason: every commit and proposal by an agent says why']);
      if (this.autonomyFor(principal, method) === 'proposes') {
        if (others.length) throw new GatewayError(403, ['An agent cannot yet propose a method on a set of objects']);
        return this.proposeForAgent(principal, idOrIri, method, inputs);
      }
    }
    // Confirming an agent's proposal commits the method it proposed, as the principal, and decides the proposal with it.
    if (this.confirms(method)) {
      const c = await this.proposalToConfirm(principal, idOrIri, method);
      const result = await this.runCommitPlanned(principal, c.target, c.method, c.inputs, undefined, undefined, [], undefined, c.confirming, c.proposal);
      return { ...result, confirmed: { proposal: c.proposal, identifier: c.identifier, agent: c.agent } };
    }
    if (this.givesSignature(method)) return this.signRequest(principal, idOrIri, method, given);
    // Where the practice names more signers, the change waits for them (spec 3.3, The notary practice).
    const practice = ask(this.graph.store, `ASK { <${method}> p:requiresSignature true }`) ? this.practiceOf(method) : undefined;
    if (practice && !('refused' in practice) && furtherSigners(this.graph.store, practice.version).length) {
      if (draftGiven || proposalGiven || others.length) throw new GatewayError(400, ['A change that several people sign cannot start from a draft, a proposal or a set of objects yet']);
      return this.startSigning(principal, idOrIri, method, inputs, practice, given);
    }
    return this.runCommitPlanned(principal, idOrIri, method, inputs, given, draftGiven, others, proposalGiven);
  }

  private async runCommitPlanned(
    principal: Principal,
    idOrIri: string,
    method: string,
    inputs: Record<string, string>,
    given?: SignatureGiven,
    draftGiven?: DraftGiven,
    others: string[] = [],
    proposalGiven?: string,
    also?: (work: Graph, changes: Change[]) => void,
    agentProposal?: string,
    /** The signing request this commit completes: its signatures are the commit's, given already. */
    completing?: string,
  ): Promise<CommitResult> {
    const accepted = draftGiven ? this.checkDraft(principal, this.resolveFor(principal, idOrIri), method, draftGiven) : undefined;
    const { object, resolvedInputs, work, at, changes, created, pending, refusals, publications } = await this.plan(principal, idOrIri, method, inputs, accepted?.text, others, also, completing);
    const signature = completing ? undefined : this.checkSignature(principal, method, given, object);
    // Publishing (spec 3.4, Publishing a world): the commit is checked; only now is the package written to the repository,
    // and only once the repository has the commit does the record take it, before the commit is recorded and saved.
    if (publications.length) {
      try {
        for (const p of publications) {
          const commit = await this.publishPackage(principal, method, object, resolvedInputs, p, at);
          this.set(work, p.record, `${NS.p}commitId`, literal(commit.id), changes);
          this.set(work, p.record, `${NS.p}commitUrl`, literal(commit.url, namedNode(`${NS.xsd}anyURI`)), changes);
        }
      } catch (error) {
        freeStore(work.store);
        throw error;
      }
      work.dataset = defaultGraphDataset(work.store);
    }
    // An export imported is kept as given before the commit that read it is recorded (spec 3.3, Both directions).
    for (const c of changes.filter((x) => x.property === `${NS.p}exportChecksum` && x.newValue)) {
      const file = this.givenFiles.get(c.newValue!.value);
      if (!file) throw new GatewayError(400, ['The export was not given with this request']);
      this.exports.keep(c.newValue!.value, file.name, file.text);
      this.givenFiles.delete(c.newValue!.value);
    }
    const fromProposal = proposalGiven ? this.proposalOutcome(proposalGiven, method, [object, ...others], resolvedInputs) : undefined;

    // 6. Record the commit: journal first, flushed to disk, then the live graph.
    const commit = `${this.dataNamespace}commit/${this.commitCount + 1}`;
    const record = this.record(commit, principal, object, method, resolvedInputs, changes, created, pending, at, signature);
    // A set method's commit names the set's other objects (spec 5.4, Acting on a set).
    for (const other of others) record.push(quad(namedNode(commit), namedNode(`${NS.p}alongWith`), namedNode(other), namedNode(commit)));
    // A confirmed agent proposal: the commit is the person's, recorded as proposed by the agent.
    if (agentProposal) record.push(quad(namedNode(commit), namedNode(`${NS.p}proposedByAgent`), namedNode(agentProposal), namedNode(commit)));
    // The last signature on a signing request: every signature given on it is bound to this commit.
    if (completing) {
      record.push(...this.bindSignatures(work, completing, commit, true), quad(namedNode(commit), namedNode(`${NS.p}completesSigning`), namedNode(completing), namedNode(commit)));
    }
    record.push(...this.signingNotices(work, changes, at));
    const removed = changes.filter((c) => c.oldValue).map((c) => quad(namedNode(c.subject), namedNode(c.property), c.oldValue!, defaultGraph()));
    const added = [...changes.filter((c) => c.newValue).map((c) => quad(namedNode(c.subject), namedNode(c.property), c.newValue!, defaultGraph())), ...record];
    // A background method's commit also starts its run, in the same entry (spec 3.4, Background runs).
    const run = analysisOf(this.graph.store, method) ? `${this.dataNamespace}run/${this.runCount + 1}` : undefined;
    if (run) added.push(...this.runRecord(run, principal, object, method, commit, at));
    // Accepting a draft: the commit names it and says whether it was edited, and the draft is decided, in the same entry.
    if (accepted) {
      const g = namedNode(commit);
      added.push(
        quad(g, namedNode(`${NS.p}fromDraft`), namedNode(accepted.draft), g),
        quad(g, namedNode(`${NS.p}editedDraft`), literal(String(accepted.edited), namedNode(`${NS.xsd}boolean`)), g),
      );
      const decided = this.decideDraft(accepted.draft, principal, 'accepted', at);
      removed.push(...decided.removed);
      added.push(...decided.added);
    }
    // Starting from a proposal: the commit names it and, for each proposed input, whether the value was kept or changed.
    if (fromProposal) {
      const g = namedNode(commit);
      added.push(quad(g, namedNode(`${NS.p}fromProposal`), namedNode(fromProposal.proposal), g));
      for (const i of fromProposal.keptInputs) added.push(quad(g, namedNode(`${NS.p}keptInput`), namedNode(i), g));
      for (const i of fromProposal.changedInputs) added.push(quad(g, namedNode(`${NS.p}changedInput`), namedNode(i), g));
      if (fromProposal.followedRecommendation !== undefined) {
        added.push(quad(g, namedNode(`${NS.p}followedRecommendation`), literal(String(fromProposal.followedRecommendation), namedNode(`${NS.xsd}boolean`)), g));
      }
      // A proposal from a conversation closes it, in the same entry (spec 3.3, Asking).
      const conversation = this.q(`SELECT ?c WHERE { GRAPH <${fromProposal.proposal}> { <${fromProposal.proposal}> p:fromConversation ?c } GRAPH ?c { ?c p:conversationStatus p:ConversationStatus-open } }`)[0]?.c;
      if (conversation) {
        const c = namedNode(conversation);
        removed.push(quad(c, namedNode(`${NS.p}conversationStatus`), namedNode(`${NS.p}ConversationStatus-open`), c));
        added.push(quad(c, namedNode(`${NS.p}conversationStatus`), namedNode(`${NS.p}ConversationStatus-closed`), c));
      }
    }
    // A version of a briefing that goes takes the counts of its use with it (spec 3.3, Briefings, Improved from use).
    const gone = changes.filter((c) => c.property === `${NS.p}versionOfBriefing` && c.oldValue && !c.newValue).map((c) => c.subject);
    removed.push(...gone.flatMap((v) => this.useQuads(v)));
    this.options.journal?.append('commit', at, removed, added);
    for (const q of removed) this.graph.store.delete(q);
    for (const q of added) this.graph.store.add(q);
    for (const v of gone) this.use.forget(v);
    // The working copy's default graph is now exactly the live one, so its validated dataset is reused.
    this.graph.dataset = work.dataset;
    // A change to the structure changes what is derived from it (spec 3.7): from the next request on, views use the new structure.
    if (this.changesStructure(method)) {
      this.endsCache.clear();
      this.compiledShapes = undefined;
    }
    this.commitCount++;
    if (run) {
      this.runCount++;
      void this.enqueue(() => this.work(run));
    }

    const changeViews = this.shownChanges(method, changes, work).map((c) => this.changeView(c, work));
    freeStore(work.store);
    return {
      commit,
      ...(refusals ? { refusals } : {}),
      changes: changeViews,
      created,
      pending,
      pendingDescriptions: this.describe_(pending),
      ...(signature ? { signature: { signerName: signature.signerName, signedAt: at.toISOString(), meaning: signature.meaning, statement: signature.statement, ...(signature.practice ? { practice: signature.practice } : {}), development: signature.development } } : {}),
      background: analysisDescriptions(this.graph.store, method),
      ...(run ? { run: this.runView(run) } : {}),
      ...(accepted ? { fromDraft: { draft: accepted.draft, model: accepted.model, edited: accepted.edited } } : {}),
      ...(fromProposal
        ? {
            fromProposal: {
              proposal: fromProposal.proposal,
              kept: fromProposal.kept,
              changed: fromProposal.changed,
              ...(fromProposal.followedRecommendation !== undefined ? { followedRecommendation: fromProposal.followedRecommendation } : {}),
            },
          }
        : {}),
    };
  }

  // ---------------------------------------------------------------- measures and observations (spec 3.2)

  /** A dataset version's rows, through the adapter. Refused with the reason when it cannot be read. */
  private datasetRows(version: string): DatasetRows {
    const v = this.q(`SELECT ?location ?format WHERE { <${version}> p:location ?location OPTIONAL { <${version}> p:format ?format } }`)[0];
    if (!v) throw new GatewayError(400, ['The dataset version names no location']);
    if (v.format && !/^Dataset-JSON/.test(v.format)) throw new GatewayError(400, [`The platform cannot read ${v.format} yet`]);
    const text = this.options.datasets?.(v.location);
    if (text === undefined) throw new GatewayError(400, [`The dataset version's file ${v.location} cannot be read`]);
    try {
      return readDatasetJson(text);
    } catch (error) {
      throw new GatewayError(400, [`The dataset version's file cannot be read: ${error instanceof Error ? error.message : 'unknown'}`]);
    }
  }

  /**
   * Checking a dataset version (spec 3.2): what is expected of it, from the domain's expectations and the measures bound to
   * its dataset, against the rows it holds. Records the counts on the version and makes a data point of each observation
   * missing or not allowed by its component's shape. Returns the data points made.
   */
  private checkObservations(work: Graph, version: string, changes: Change[]): string[] {
    const ds = this.q(`SELECT ?dataset ?for ?observedColumn ?observedType ?occasionColumn ?occasionType ?occasionMatch WHERE {
        <${version}> p:versionOf ?dataset . ?dataset p:observedColumn ?observedColumn ; p:observedType ?observedType ;
          p:occasionColumn ?occasionColumn ; p:occasionType ?occasionType ; p:occasionMatch ?occasionMatch .
        OPTIONAL { ?dataset p:datasetFor ?for } }`)[0];
    if (!ds) throw new GatewayError(400, ['The dataset does not say which columns name its objects and occasions']);
    const data = this.datasetRows(version);
    // The components bound in this dataset, with their shapes: datatype, unit and plausible range.
    const bindings = this.q(`SELECT ?component ?label ?measure ?where ?value ?valueColumn ?unitColumn ?datatype ?unit ?min ?max WHERE {
        ?b p:inDataset <${ds.dataset}> ; p:bindsComponent ?component ; p:whereColumn ?where ; p:whereValue ?value ; p:valueColumn ?valueColumn .
        ?component rdfs:label ?label ; p:componentOf ?measure .
        OPTIONAL { ?b p:unitColumn ?unitColumn } OPTIONAL { ?component sh:datatype ?datatype } OPTIONAL { ?component p:unitLabel ?unit }
        OPTIONAL { ?component sh:minInclusive ?min } OPTIONAL { ?component sh:maxInclusive ?max } }`);
    let observedIndex: number, occasionIndex: number;
    const columns = new Map<string, number>();
    try {
      observedIndex = data.column(ds.observedColumn);
      occasionIndex = data.column(ds.occasionColumn);
      for (const b of bindings) for (const c of [b.where, b.valueColumn, b.unitColumn].filter(Boolean)) columns.set(c, data.column(c));
    } catch (error) {
      throw new GatewayError(400, [`The dataset version's file does not match its bindings: ${error instanceof Error ? error.message : 'unknown'}`]);
    }
    // What the version holds, by object, occasion and component.
    const held = new Map<string, { value: unknown; unit?: unknown }>();
    for (const row of data.rows) {
      for (const b of bindings) {
        if (String(row[columns.get(b.where)!]) !== b.value) continue;
        held.set(`${row[observedIndex]}|${row[occasionIndex]}|${b.component}`, { value: row[columns.get(b.valueColumn)!], ...(b.unitColumn ? { unit: row[columns.get(b.unitColumn)!] } : {}) });
      }
    }
    // What is expected of it: each occasion of the domain's expectations, within what the dataset is for, and the
    // components of the measures expected there that this dataset binds.
    const expected: { observed: string; observedId: string; occasion: string; occasionKey: string; component: (typeof bindings)[number] }[] = [];
    for (const e of this.q(`SELECT ?observedAlong ?measuresAlong ?state ?scopeAlong WHERE { ?e a p:Expectation ; p:occasionType <${ds.occasionType}> ;
        p:observedAlong ?observedAlong ; p:measuresAlong ?measuresAlong OPTIONAL { ?e p:occasionState ?state } OPTIONAL { ?e p:scopeAlong ?scopeAlong } }`)) {
      const occasions = this.q(`SELECT ?occasion ?key ?observed ?observedId (GROUP_CONCAT(STR(?measure); separator=" ") AS ?measures) WHERE {
          ?occasion a <${ds.occasionType}> ; <${ds.occasionMatch}> ?key ; <${e.observedAlong}> ?observed ; ${e.measuresAlong} ?measure .
          ?observed a <${ds.observedType}> ; p:identifier ?observedId .
          ${e.state ? `?occasion ?stateDim <${e.state}> .` : ''}
          ${e.scopeAlong && ds.for ? `?occasion ${e.scopeAlong} <${ds.for}> .` : ''} } GROUP BY ?occasion ?key ?observed ?observedId ORDER BY ?observedId ?key`);
      for (const o of occasions) {
        const measures = new Set(o.measures.split(' '));
        for (const b of bindings) if (measures.has(b.measure)) expected.push({ observed: o.observed, observedId: o.observedId, occasion: o.occasion, occasionKey: o.key, component: b });
      }
    }
    // Each expected observation: received, missing, or not allowed by its component's shape.
    const made: string[] = [];
    let received = 0;
    let missing = 0;
    let notAllowed = 0;
    const point = (e: (typeof expected)[number], kind: 'missing' | 'notAllowed', reason: string, value?: unknown, unit?: unknown) => {
      const p = this.mint(work, `${NS.p}DataPoint`, changes);
      this.set(work, p, `${NS.p}dataPointStatus`, namedNode(`${NS.p}DataPointStatus-open`), changes, false);
      this.set(work, p, `${NS.p}dataPointKind`, namedNode(`${NS.p}DataPointKind-${kind}`), changes, false);
      this.set(work, p, `${NS.p}pointOf`, namedNode(e.observed), changes, false);
      this.set(work, p, `${NS.p}atOccasion`, namedNode(e.occasion), changes, false);
      this.set(work, p, `${NS.p}forComponent`, namedNode(e.component.component), changes, false);
      this.set(work, p, `${NS.p}seenIn`, namedNode(version), changes, false);
      this.set(work, p, `${NS.p}reason`, literal(reason), changes, false);
      if (value !== undefined && value !== null && value !== '') {
        const numeric = typeof value === 'number' || /^-?\d+(\.\d+)?$/.test(String(value));
        this.set(work, p, `${NS.p}observedValue`, numeric ? literal(String(Number(value)), namedNode(`${NS.xsd}decimal`)) : literal(String(value)), changes, false);
      }
      if (unit !== undefined && unit !== null && unit !== '') this.set(work, p, `${NS.p}observedUnit`, literal(String(unit)), changes, false);
      made.push(p);
    };
    for (const e of expected) {
      const got = held.get(`${e.observedId}|${e.occasionKey}|${e.component.component}`);
      if (!got || got.value === null || got.value === undefined || got.value === '') {
        missing++;
        point(e, 'missing', `Expected at ${e.occasionKey} and not in this version`);
        continue;
      }
      received++;
      const c = e.component;
      const numberType = [`${NS.xsd}decimal`, `${NS.xsd}integer`, `${NS.xsd}double`].includes(c.datatype ?? '');
      const n = Number(got.value);
      const unitSeen = got.unit === undefined || got.unit === null ? undefined : String(got.unit);
      const reasons = [
        ...(numberType && !Number.isFinite(n) ? [`${String(got.value)} is not a number`] : []),
        ...(c.unit && unitSeen !== undefined && unitSeen !== c.unit ? [`the unit is ${unitSeen}, not ${c.unit}`] : []),
        ...(numberType && Number.isFinite(n) && c.min !== undefined && n < Number(c.min) ? [`${n} ${c.unit ?? ''} is below the plausible ${c.min}`.replace('  ', ' ')] : []),
        ...(numberType && Number.isFinite(n) && c.max !== undefined && n > Number(c.max) ? [`${n} ${c.unit ?? ''} is above the plausible ${c.max}`.replace('  ', ' ')] : []),
      ];
      if (reasons.length) {
        notAllowed++;
        point(e, 'notAllowed', reasons.join('; ').replace(/^./, (x) => x.toUpperCase()), got.value, got.unit);
      }
    }
    const count = (n: number) => literal(String(n), namedNode(`${NS.xsd}integer`));
    this.set(work, version, `${NS.p}expectedObservations`, count(expected.length), changes);
    this.set(work, version, `${NS.p}receivedObservations`, count(received), changes);
    this.set(work, version, `${NS.p}missingObservations`, count(missing), changes);
    this.set(work, version, `${NS.p}notAllowedObservations`, count(notAllowed), changes);
    return made;
  }

  // ---------------------------------------------------------------- structure evolution (spec 3.7)

  /**
   * The structure's own objects (spec 3.7) are the ontology's resources, so they carry no identifier in the files. Each is
   * identified by its local name, such as StudyScenario; where two share one, by its namespace's prefix as well.
   */
  private identifyStructure(): void {
    const rows = this.q(`SELECT DISTINCT ?r WHERE { ?t a p:ObjectType ; p:inDomain p:Structure . ?r a ?t FILTER(isIRI(?r)) FILTER NOT EXISTS { ?r p:identifier ?i } }`);
    if (!rows.length) return;
    const local = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
    const taken = new Set(this.q(`SELECT ?i WHERE { ?r p:identifier ?i }`).map((r) => r.i));
    const byLocal = new Map<string, string[]>();
    for (const { r } of rows) byLocal.set(local(r), [...(byLocal.get(local(r)) ?? []), r]);
    const prefixOf = (iri: string) => Object.entries(NS).find(([, ns]) => iri.startsWith(ns) && !iri.slice(ns.length).includes('/'))?.[0] ?? 'x';
    for (const [name, iris] of byLocal) {
      for (const iri of iris) {
        const identifier = iris.length > 1 || taken.has(name) ? `${prefixOf(iri)}:${name}` : name;
        this.graph.store.add(quad(namedNode(iri), namedNode(`${NS.p}identifier`), literal(identifier), defaultGraph()));
      }
    }
    this.graph.dataset = defaultGraphDataset(this.graph.store);
  }

  /** The operations of a change set, in the order they were added. */
  private operationsOf(changeSet: string, graph: Graph = this.graph) {
    return this.q(`SELECT ?op ?id ?kind ?set ?value ?label ?replacement ?created ?role ?variant ?system ?grantName ?mapsTo ?briefed ?briefedRole ?draft WHERE { ?op p:operationOf <${changeSet}> ; p:identifier ?id ; p:operationKind ?kind .
        OPTIONAL { ?op p:onValueSet ?set } OPTIONAL { ?op p:onValue ?value } OPTIONAL { ?op p:newLabel ?label } OPTIONAL { ?op p:replacement ?replacement }
        OPTIONAL { ?op p:createdValue ?created } OPTIONAL { ?op p:onRole ?role } OPTIONAL { ?op p:fromVariant ?variant }
        OPTIONAL { ?op p:onSystem ?system } OPTIONAL { ?op p:outsideGrantName ?grantName } OPTIONAL { ?op p:mapsTo ?mapsTo }
        OPTIONAL { ?op p:onBriefingOf ?briefed } OPTIONAL { ?op p:briefedRole ?briefedRole } OPTIONAL { ?op p:briefingDraft ?draft } }`, graph).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  }

  /** The value sets a change set touches: those it adds to, and those of the values it changes. */
  private valueSetsTouched(changeSet: string): string[] {
    return [...new Set(this.operationsOf(changeSet).flatMap((op) => (op.set ? [op.set] : op.value ? this.q(`SELECT ?s WHERE { <${op.value}> skos:inScheme ?s }`).map((r) => r.s) : [])))];
  }

  /**
   * Who owns a value set (spec 3.7, Owners approve): the roles that create or edit the types whose state dimensions take
   * their values from it; the Structure Steward when no role does.
   */
  private ownersOf(valueSet: string): string[] {
    const roles = this.q(`SELECT DISTINCT ?role WHERE { ?d p:valuesFrom <${valueSet}> ; p:dimensionOf ?t . { ?role p:mayEdit ?t } UNION { ?role p:mayCreate ?t } } ORDER BY ?role`).map((r) => r.role);
    return roles.length ? roles : [`${NS.p}StructureSteward`];
  }

  /** The person who drafted a change set: who created it. */
  private drafterOf(changeSet: string): string | undefined {
    // The commit that created it: through its form, or through a method that drafts one, such as Make it the default.
    return this.q(`SELECT ?who WHERE { GRAPH ?c { ?c prov:wasAssociatedWith ?who ; p:change ?ch . ?ch p:changedSubject <${changeSet}> ; p:changedProperty rdf:type } }`)[0]?.who;
  }

  /** Why the principal may not approve or reject this change set (spec 3.7): only an owner of every part, never its drafter alone, never an agent. */
  private ownerBlocks(principal: Principal, object: string, method: string, completing?: string): string[] {
    const who = this.whoBlocks(principal, object, method, completing);
    if (who.length) return who;
    if (!ask(this.graph.store, `ASK { <${method}> p:approvedByOwners true }`)) return [];
    if (this.isAgent(principal)) return ['Agents never approve or reject a change to the structure'];
    if (this.drafterOf(object) === principal.person) return ['You drafted this change set, so someone else must decide on it'];
    const label = (iri: string) => this.q(`SELECT ?l WHERE { { <${iri}> skos:prefLabel ?l } UNION { <${iri}> rdfs:label ?l } } LIMIT 1`)[0]?.l ?? iri;
    const blocks: string[] = [];
    for (const set of this.valueSetsTouched(object)) {
      const owners = this.ownersOf(set);
      if (!owners.some((owner) => this.roles(principal).includes(owner))) blocks.push(`Only an owner of ${label(set)} may decide on this: ${owners.map(label).join(' or ')}`);
    }
    // A canonical role is owned by the Structure Steward, until a domain names its owner (spec 3.7, Owners approve).
    for (const role of new Set(this.operationsOf(object).flatMap((op) => (op.role ? [op.role] : [])))) {
      const owners = [`${NS.p}StructureSteward`];
      if (!owners.some((owner) => this.roles(principal).includes(owner))) blocks.push(`Only an owner of ${label(role)} may decide on this: ${owners.map(label).join(' or ')}`);
    }
    // An outside system's mapping is owned by the roles that may create outside systems (spec 3.3, Both directions).
    for (const system of new Set(this.operationsOf(object).flatMap((op) => (op.system ? [op.system] : [])))) {
      const found = this.q(`SELECT DISTINCT ?role WHERE { <${system}> a ?t . ?t a p:ObjectType . ?role p:mayCreate ?t } ORDER BY ?role`).map((r) => r.role);
      const owners = found.length ? found : [`${NS.p}StructureSteward`];
      if (!owners.some((owner) => this.roles(principal).includes(owner))) blocks.push(`Only an owner of ${this.identifierOf(system)} may decide on this: ${owners.map(label).join(' or ')}`);
    }
    // A briefing is owned by the owners of its type (spec 3.3, Briefings).
    for (const type of new Set(this.operationsOf(object).flatMap((op) => (op.briefed ? [op.briefed] : [])))) {
      const owners = briefingOwners(this.graph.store, type);
      if (!owners.some((owner) => this.roles(principal).includes(owner))) blocks.push(`Only an owner of ${this.typeLabels(type).pluralLabel.toLowerCase()} may decide on this: ${owners.map(label).join(' or ')}`);
    }
    return blocks;
  }

  /**
   * Who may run a method on this object, when the method says (spec 3.4, Outside agents): only the principal reached along
   * its path, such as an agent's accountable person deciding its proposal, and never the one it names, such as the person
   * who registered an agent approving it.
   */
  private whoBlocks(principal: Principal, object: string, method: string, completing?: string): string[] {
    const label = (iri: string) => this.q(`SELECT ?l WHERE { <${iri}> rdfs:label ?l }`)[0]?.l ?? iri;
    const task = this.taskWords(method, object);
    const blocks: string[] = [];
    const only = this.q(`SELECT ?path WHERE { <${method}> p:onlyBy ?path }`)[0]?.path;
    if (only) {
      const allowed = this.q(`SELECT DISTINCT ?who WHERE { <${object}> ${this.pathSparql(only)} ?who }`).map((r) => r.who);
      if (!allowed.includes(principal.person)) blocks.push(`Only ${allowed.map(label).join(' or ') || 'its accountable person'} may ${task.onThis}`);
    }
    for (const { property, propertyLabel } of this.q(`SELECT ?property ?propertyLabel WHERE { <${method}> p:notBy ?property . ?property rdfs:label ?propertyLabel }`)) {
      if (ask(this.graph.store, `ASK { <${object}> <${property}> <${principal.person}> }`)) blocks.push(`${propertyLabel[0].toUpperCase()}${propertyLabel.slice(1)} you, so someone else must ${task.onIt}`);
    }
    // A signed method's actor is the signer (spec 3.4): when it must be someone other than a person the object names, such
    // as a submission's preparer approving it (separation of duties), that person cannot run it at all.
    if (ask(this.graph.store, `ASK { <${method}> p:requiresSignature true }`) && !this.givesSignature(method)) {
      // A request keeps the practice version it started under, so completing one never asks which runs today.
      const practice = completing ? undefined : this.practiceOf(method);
      if (practice && 'refused' in practice) blocks.push(practice.refused);
      for (const { property, propertyLabel } of this.q(`SELECT DISTINCT ?property ?propertyLabel WHERE { <${method}> p:input ?i . ?i p:isActor true ; p:distinctFrom ?property . ?property rdfs:label ?propertyLabel }`)) {
        if (ask(this.graph.store, `ASK { <${object}> <${property}> <${principal.person}> }`)) blocks.push(`${propertyLabel[0].toUpperCase()}${propertyLabel.slice(1)} you, so someone else must ${task.onIt}`);
      }
      // One request at a time for a method on an object (spec 3.3, The notary practice).
      for (const waiting of waitingRequests(this.graph.store, { method, target: object }).filter((r) => r !== completing)) {
        const r = signingRequest(this.graph.store, waiting);
        blocks.push(`Waiting in ${r.identifier} for ${this.aRole(r.role!)} to sign`);
      }
    }
    if (ask(this.graph.store, `ASK { <${method}> p:byNextSigner true }`)) blocks.push(...this.signerBlocks(principal, object, method, task));
    return blocks;
  }

  // ---------------------------------------------------------------- several signers (spec 3.3, The notary practice)

  /** A role as a sentence names one person who holds it, such as "a Clinical Scientist". */
  private aRole(role: string): string {
    const label = this.q(`SELECT ?l WHERE { <${role}> rdfs:label ?l }`)[0]?.l ?? role;
    return `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`;
  }

  private givesSignature(method: string): boolean {
    return ask(this.graph.store, `ASK { <${method}> p:effect/a p:GiveSignature }`);
  }

  /** Whole days a request has waited. */
  private daysWaited(r: SigningRequest): number {
    return Math.floor((this.now().getTime() - Date.parse(r.since)) / 86_400_000);
  }

  /** Why the principal is not the next signer of a request. Empty when they are, or when it no longer waits, which its precondition says. */
  private signerBlocks(principal: Principal, request: string, method: string, task: { onIt: string; onThis: string }): string[] {
    const r = signingRequest(this.graph.store, request);
    if (!r.waiting) return [];
    const blocks: string[] = [];
    if (!this.roles(principal).includes(r.role!)) blocks.push(`Only ${this.aRole(r.role!)} may ${task.onThis}`);
    if (signaturesOn(this.graph.store, request).some((x) => x.signer === principal.person)) blocks.push(`You have already signed it, so someone else must ${task.onIt}`);
    // Separation of duties on the object holds for every signer, as for the first.
    for (const { property, propertyLabel } of this.q(`SELECT DISTINCT ?property ?propertyLabel WHERE { { <${r.method}> p:notBy ?property } UNION { <${r.method}> p:input ?i . ?i p:isActor true ; p:distinctFrom ?property } ?property rdfs:label ?propertyLabel }`)) {
      if (ask(this.graph.store, `ASK { <${r.target}> <${property}> <${principal.person}> }`)) blocks.push(`${this.identifierOf(r.target)}: ${propertyLabel} you, so someone else must ${task.onIt}`);
    }
    const limit = this.givesSignature(method) ? waitsAtMost(this.graph.store, r.version) : undefined;
    if (limit !== undefined && this.now().getTime() - Date.parse(r.since) > limit * 86_400_000) {
      blocks.push(`It has waited longer than the ${limit} ${limit === 1 ? 'day' : 'days'} its practice allows, so it can no longer be signed. ${r.startedByName} may withdraw it and start again`);
    }
    return blocks;
  }

  /** The inputs the first signer gave, as they gave them. */
  private givenOn(r: SigningRequest): Record<string, string> {
    return Object.fromEntries(r.inputs.map((i) => [i.name, i.value]));
  }

  /** Whether a change is to the request itself or one of its signatures, rather than what it commits. */
  private ofRequest(r: SigningRequest, c: Change): boolean {
    return c.subject === r.request || c.subject.startsWith(`${r.request}/`);
  }

  /**
   * The request the principal may sign now: theirs to sign, on an object they may see, unchanged since it was signed, and
   * with every earlier signer still holding the role they signed in. What the change needs is checked again as it is planned.
   */
  private async requestToSign(principal: Principal, idOrIri: string, method: string): Promise<SigningRequest> {
    const request = this.resolveFor(principal, idOrIri);
    const own = await this.plan(principal, request, method, {});
    freeStore(own.work.store);
    const r = signingRequest(this.graph.store, request);
    if ((await fingerprintOf(this.graph.store, r)) !== r.fingerprint) {
      throw new GatewayError(400, [`${this.identifierOf(r.target)} has changed since it was signed, so the signatures no longer count. ${r.startedByName} may withdraw the request and start again`]);
    }
    // The commit is the first signer's, so they must still be able to make it; the reasons are said as theirs, not the signer's.
    const starter: Principal = { person: r.startedBy };
    const kept = this.capacities(starter, r.method, r.target).length ? this.ownerBlocks(starter, r.target, r.method, r.request) : ['they no longer hold a role that may run it'];
    if (kept.length) {
      const label = this.q(`SELECT ?l WHERE { <${r.method}> rdfs:label ?l }`)[0].l;
      throw new GatewayError(400, [`${r.startedByName} started this and can no longer run ${label} on ${this.identifierOf(r.target)}: ${kept.join('; ')}. Decline it, so it can be started again`]);
    }
    const signers = furtherSigners(this.graph.store, r.version);
    signaturesOn(this.graph.store, request).slice(1).forEach((x, i) => {
      if (!this.roles({ person: x.signer }).includes(signers[i].role)) throw new GatewayError(400, [`${x.signerName} signed as ${this.aRole(signers[i].role)} and no longer holds that role. ${r.startedByName} may withdraw the request and start again`]);
    });
    return r;
  }

  /** What the last signature changes on the request itself, in the commit it makes. */
  private completes(r: SigningRequest) {
    return (work: Graph, changes: Change[]) => {
      this.set(work, r.request, `${NS.p}signingStatus`, namedNode(`${NS.p}SigningStatus-signed`), changes);
      this.set(work, r.request, `${NS.p}waitsForRole`, undefined, changes);
      this.set(work, r.request, `${NS.p}committedIn`, namedNode(`${this.dataNamespace}commit/${this.commitCount + 1}`), changes);
    };
  }

  /** Adds a signature to a request, with the fingerprint of what it signs. */
  private addSignature(work: Graph, request: string, principal: Principal, place: number, signature: SignatureRequest, fingerprint: string, at: Date, changes: Change[]) {
    const node = `${request}/signature/${place}`;
    const add = (property: string, value: Term) => this.set(work, node, property, value, changes, false);
    this.set(work, request, `${NS.p}signature`, namedNode(node), changes, false);
    add(RDF_TYPE, namedNode(`${NS.p}Signature`));
    add(`${NS.p}order`, literal(String(place), namedNode(`${NS.xsd}integer`)));
    add(`${NS.p}signedBy`, namedNode(signature.signer));
    add(`${NS.p}signedAt`, xsdDateTime(at));
    add(`${NS.p}meaning`, literal(signature.meaning));
    add(`${NS.p}statement`, literal(signature.statement));
    add(`${NS.p}signedFingerprint`, literal(fingerprint));
    if (principal.account) add(`${NS.p}signedInAs`, literal(principal.account));
    if (signature.development) add(`${NS.p}isDevelopmentSignature`, literal('true', namedNode(`${NS.xsd}boolean`)));
  }

  /** A commit's own record of a request's signatures, all of them or the latest, with the practice version they are under. */
  private bindSignatures(work: Graph, request: string, commit: string, all: boolean): oxigraph.Quad[] {
    const g = namedNode(commit);
    const given = signaturesOn(work.store, request);
    return [
      quad(g, namedNode(`${NS.p}ranUnder`), namedNode(signingRequest(work.store, request).version), g),
      ...(all ? given : given.slice(-1)).flatMap((x) => [
        quad(g, namedNode(`${NS.p}signature`), namedNode(x.signature), g),
        ...(work.store.match(namedNode(x.signature), null, null, defaultGraph()) as oxigraph.Quad[]).map((q) => quad(q.subject, q.predicate, q.object, g)),
      ]),
    ];
  }

  /**
   * The first of several signatures: the method is checked as a commit is and signed, then waits in a signing request for
   * the practice's next signer. Nothing it would change changes.
   */
  private async startSigning(principal: Principal, idOrIri: string, method: string, inputs: Record<string, string>, practice: PracticeInForce, given?: SignatureGiven): Promise<CommitResult> {
    const planned = await this.plan(principal, idOrIri, method, inputs);
    const target = planned.object;
    // What the change touches that exists already is part of what is signed, as are the objects its inputs name.
    const touched = [...planned.changes.map((c) => c.subject), ...[...planned.resolvedInputs.values()].filter((v) => v.termType === 'NamedNode').map((v) => v.value)];
    const also = [...new Set(touched)].filter((o) => o !== target && this.isObjectNode(o) && !ask(this.graph.store, `ASK { <${o}> a p:SigningRequest }`));
    freeStore(planned.work.store);
    const signature = this.checkSignature(principal, method, given, target)!;
    const at = this.now();
    const inputIris = new Map(this.inputs(method).map((i) => [i.name, i.input]));
    const signedInputs = Object.entries(inputs).map(([name, value]) => ({ input: inputIris.get(name)!, value }));
    const fingerprint = await fingerprintOf(this.graph.store, { method, target, inputs: signedInputs, also });

    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    const request = this.mint(work, `${NS.p}SigningRequest`, changes);
    const set = (property: string, value: Term) => this.set(work, request, `${NS.p}${property}`, value, changes, false);
    const [next] = furtherSigners(this.graph.store, practice.version);
    set('signingStatus', namedNode(`${NS.p}SigningStatus-waiting`));
    set('signingMethod', namedNode(method));
    set('signingTarget', namedNode(target));
    set('startedBy', namedNode(principal.person));
    set('waitingSince', xsdDateTime(at));
    set('signedUnder', namedNode(practice.version));
    set('waitsForRole', namedNode(next.role));
    set('signedFingerprint', literal(fingerprint));
    for (const o of also) set('alsoSigned', namedNode(o));
    signedInputs.forEach(({ input, value }, i) => {
      const iv = `${request}/input/${i + 1}`;
      set('inputValue', namedNode(iv));
      this.set(work, iv, RDF_TYPE, namedNode(`${NS.p}InputValue`), changes, false);
      this.set(work, iv, `${NS.p}forInput`, namedNode(input), changes, false);
      this.set(work, iv, `${NS.rdf}value`, literal(value), changes, false);
    });
    this.addSignature(work, request, principal, 1, signature, fingerprint, at, changes);
    const result = await this.commitSigned(principal, request, `${NS.p}Create`, work, changes, [request], this.capacities(principal, method, target));
    return { ...result, signature: this.signatureGiven(signature, at), awaiting: { request, identifier: this.identifierOf(request), roleLabel: next.roleLabel } };
  }

  /** A later signature: recorded on the request, which goes on to the next signer; or the last, which commits the change as its first signer's. */
  private async signRequest(principal: Principal, idOrIri: string, method: string, given?: SignatureGiven): Promise<CommitResult> {
    const r = await this.requestToSign(principal, idOrIri, method);
    const signature = this.checkSignature(principal, method, given, r.request)!;
    const starter: Principal = { person: r.startedBy };
    const place = signaturesOn(this.graph.store, r.request).length + 1;
    const next = furtherSigners(this.graph.store, r.version)[place - 1];
    const at = this.now();
    if (!next) {
      const complete = this.completes(r);
      const result = await this.runCommitPlanned(starter, r.target, r.method, this.givenOn(r), undefined, undefined, [], undefined, (work, changes) => {
        this.addSignature(work, r.request, principal, place, signature, r.fingerprint, at, changes);
        complete(work, changes);
      }, undefined, r.request);
      return {
        ...result,
        changes: result.changes.filter((c) => c.subject !== r.request && !c.subject.startsWith(`${r.request}/`)),
        signature: this.signatureGiven(signature, at),
        completed: { request: r.request, identifier: r.identifier, object: r.target, objectIdentifier: this.identifierOf(r.target), signedBy: signaturesOn(this.graph.store, r.request).map((x) => x.signerName) },
      };
    }
    // The change is planned as the first signer's, so nobody signs what could no longer be committed.
    const planned = await this.plan(starter, r.target, r.method, this.givenOn(r), undefined, [], this.completes(r), r.request);
    freeStore(planned.work.store);
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    this.addSignature(work, r.request, principal, place, signature, r.fingerprint, at, changes);
    this.set(work, r.request, `${NS.p}waitsForRole`, namedNode(next.role), changes);
    const result = await this.commitSigned(principal, r.request, method, work, changes, [], this.capacities(principal, method, r.request));
    return { ...result, signature: this.signatureGiven(signature, at), awaiting: { request: r.request, identifier: r.identifier, roleLabel: next.roleLabel } };
  }

  /** Validates and records a change to a signing request, with the signature just given bound to its commit. */
  private async commitSigned(principal: Principal, request: string, method: string, work: Graph, changes: Change[], created: string[], by: string[]): Promise<CommitResult> {
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work, this.shapesValidator());
    if (problems.length) {
      freeStore(work.store);
      throw new GatewayError(400, problems);
    }
    const result = this.commitPlanned(principal, request, method, work, changes, created, { by, bind: (commit) => this.bindSignatures(work, request, commit, false) });
    freeStore(work.store);
    // What a person reads is the signature and what it waits for, which the result says; the request's own record is on its page.
    return { ...result, changes: [] };
  }

  private signatureGiven(s: SignatureRequest, at: Date): NonNullable<CommitResult['signature']> {
    return { signerName: s.signerName, signedAt: at.toISOString(), meaning: s.meaning, statement: s.statement, ...(s.practice ? { practice: s.practice } : {}), development: s.development };
  }

  /** Voids each waiting request whose signed objects a commit changes, in that commit (spec 3.3, The notary practice). */
  private async voidSignings(work: Graph, changes: Change[]): Promise<void> {
    if (!changes.length) return;
    for (const request of waitingRequests(work.store)) {
      const r = signingRequest(work.store, request);
      if ((await fingerprintOf(work.store, r)) === r.fingerprint) continue;
      this.set(work, request, `${NS.p}signingStatus`, namedNode(`${NS.p}SigningStatus-voided`), changes);
      this.set(work, request, `${NS.p}waitsForRole`, undefined, changes);
    }
  }

  /** Tells the person who started a signing request that it was signed, declined or voided: part of the entry that ended it. */
  private signingNotices(work: Graph, changes: Change[], at: Date): oxigraph.Quad[] {
    const quads: oxigraph.Quad[] = [];
    for (const c of changes) {
      if (c.property !== `${NS.p}signingStatus` || !c.newValue) continue;
      const how = c.newValue.value.slice(`${NS.p}SigningStatus-`.length);
      if (!['signed', 'declined', 'voided'].includes(how)) continue;
      const r = signingRequest(work.store, c.subject);
      const label = this.q(`SELECT ?l WHERE { <${r.method}> rdfs:label ?l }`)[0].l;
      const on = this.q(`SELECT ?id WHERE { <${r.target}> p:identifier ?id }`, work)[0]?.id ?? r.target;
      const declined = this.q(`SELECT ?name ?why WHERE { <${r.request}> p:declinedBy/rdfs:label ?name ; p:whyDeclined ?why }`, work)[0];
      const [title, message] =
        how === 'signed' ? [`${label} signed by everyone`, `${signaturesOn(work.store, r.request).map((x) => x.signerName).join(' and ')} signed ${r.identifier}, so the change to ${on} is committed.`]
        : how === 'declined' ? [`${label} declined`, `${declined.name} declined to sign ${r.identifier} for ${on}: ${declined.why}`]
        : [`${label} needs signing again`, `${on} changed after it was signed, so the signatures in ${r.identifier} no longer count. Run it again to start again.`];
      const n = namedNode(`${this.dataNamespace}notification/${++this.notificationCount}`);
      const add = (property: string, o: Term) => quads.push(quad(n, namedNode(property), o as oxigraph.Quad['object'], n));
      add(RDF_TYPE, namedNode(`${NS.p}Notification`));
      add(`${NS.p}recipient`, namedNode(r.startedBy));
      add(`${NS.p}target`, namedNode(r.target));
      add(`${NS.p}title`, literal(title));
      add(`${NS.p}message`, literal(message));
      add(`${NS.prov}generatedAtTime`, xsdDateTime(at));
      if (how !== 'signed') {
        add(`${NS.p}isWarning`, literal('true', namedNode(`${NS.xsd}boolean`)));
        add(`${NS.p}clearedBy`, namedNode(r.method));
      }
    }
    return quads;
  }

  /** What a signing request's page shows (spec 3.3, The notary practice). */
  private signingView(request: string): SigningView {
    const r = signingRequest(this.graph.store, request);
    const given = signaturesOn(this.graph.store, request);
    const signers = furtherSigners(this.graph.store, r.version);
    const limit = waitsAtMost(this.graph.store, r.version);
    return {
      on: this.summary(r.target),
      practice: practiceVersion(this.graph.store, r.version, false),
      inputs: r.inputs.map(({ label, value }) => ({ label, value: this.q(`SELECT ?l WHERE { ?v skos:prefLabel|rdfs:label|p:identifier ?l FILTER(STR(?v) = ${JSON.stringify(value)}) } LIMIT 1`)[0]?.l ?? value })),
      signers: [
        ...given.map((x, i) => ({ meaning: x.meaning, signerName: x.signerName, signedAt: x.signedAt, ...(i ? { roleLabel: signers[i - 1].roleLabel } : {}) })),
        ...(r.waiting ? signers.slice(given.length - 1).map(({ meaning, roleLabel }) => ({ meaning, roleLabel })) : []),
      ],
      ...(r.waiting ? { waitingDays: this.daysWaited(r), ...(limit === undefined ? {} : { atMostDays: limit }) } : {}),
    };
  }

  /**
   * A method on an object as a reason says it (spec 3.4, A reason names the task plainly): a label that is a verb, or a
   * verb and the object's type, becomes the verb and "it" or "this <type>"; any other label is said whole.
   */
  private taskWords(method: string, object: string): { onIt: string; onThis: string } {
    const doing = (this.q(`SELECT ?l WHERE { <${method}> rdfs:label ?l }`)[0]?.l ?? method).toLowerCase();
    if (!doing.includes(' ')) return { onIt: `${doing} it`, onThis: `${doing} this` };
    for (const { l } of this.q(`SELECT ?l WHERE { <${object}> a ?type . ?type rdfs:label ?l }`)) {
      const type = l.toLowerCase();
      if (doing.endsWith(` ${type}`)) {
        const verb = doing.slice(0, -type.length - 1);
        return { onIt: `${verb} it`, onThis: `${verb} this ${type}` };
      }
    }
    return { onIt: doing, onThis: doing };
  }

  /** What an agent may do alone with a method (spec 3.4, Outside agents, Autonomy): as the method allows, or lower for this agent. */
  private autonomyFor(principal: Principal, method: string): 'acts' | 'proposes' | 'never' {
    const declared = this.q(`SELECT ?a WHERE { <${method}> p:agentAutonomy ?a }`)[0]?.a;
    if (declared === `${NS.p}Never`) return 'never';
    if (declared !== `${NS.p}Acts`) return 'proposes';
    return ask(this.graph.store, `ASK { <${principal.person}> p:proposesOnly <${method}> }`) ? 'proposes' : 'acts';
  }

  /** The method, object and inputs an agent proposed, once the principal may confirm the proposal now. */
  private async proposalToConfirm(principal: Principal, idOrIri: string, method: string) {
    const proposal = this.resolveFor(principal, idOrIri);
    const own = await this.plan(principal, proposal, method, {});
    freeStore(own.work.store);
    const r = this.q(`SELECT ?method ?target ?agent ?id WHERE { <${proposal}> p:proposedMethod ?method ; p:proposalTarget ?target ; p:proposingAgent ?agent ; p:identifier ?id }`)[0];
    const inputs = Object.fromEntries(this.q(`SELECT ?name ?value WHERE { <${proposal}> p:inputValue ?iv . ?iv p:forInput ?i ; rdf:value ?value . ?i p:inputName ?name }`).map((x) => [x.name, x.value]));
    const confirming = (work: Graph, changes: Change[]) => {
      this.set(work, proposal, `${NS.p}agentProposalStatus`, namedNode(`${NS.p}AgentProposalStatus-confirmed`), changes);
      this.set(work, proposal, `${NS.p}confirmedIn`, namedNode(`${this.dataNamespace}commit/${this.commitCount + 1}`), changes);
    };
    return { proposal, identifier: r.id, agent: r.agent, target: r.target, method: r.method, inputs, confirming };
  }

  private confirms(method: string): boolean {
    return ask(this.graph.store, `ASK { <${method}> p:effect/a p:CommitAgentProposal }`);
  }

  /**
   * An agent's commit where the method only proposes (spec 3.4, Outside agents, Autonomy): checked as a preview is, then
   * recorded as a proposal for its accountable person, with the inputs and the agent's reason. Nothing it proposes changes.
   */
  private async proposeForAgent(principal: Principal, idOrIri: string, method: string, inputs: Record<string, string>): Promise<CommitResult> {
    const planned = await this.plan(principal, idOrIri, method, inputs);
    freeStore(planned.work.store);
    // One proposal at a time for the same method on the same object: the first still waits for its decision.
    const waiting = this.q(`SELECT ?id WHERE { ?x a p:AgentProposal ; p:proposingAgent <${principal.person}> ; p:proposedMethod <${method}> ;
        p:proposalTarget <${planned.object}> ; p:agentProposalStatus p:AgentProposalStatus-pending ; p:identifier ?id }`)[0];
    if (waiting) throw new GatewayError(400, [`${waiting.id} already proposes this and waits for a decision`]);
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    const proposal = this.mint(work, `${NS.p}AgentProposal`, changes);
    const set = (property: string, value: Term) => this.set(work, proposal, `${NS.p}${property}`, value, changes, false);
    set('agentProposalStatus', namedNode(`${NS.p}AgentProposalStatus-pending`));
    set('proposingAgent', namedNode(principal.person));
    set('proposedMethod', namedNode(method));
    set('proposalTarget', namedNode(planned.object));
    set('agentReason', literal(principal.reason!.trim()));
    if (principal.client) set('agentVersion', literal(`${principal.client.name} ${principal.client.version}`));
    let i = 0;
    for (const [input, value] of planned.resolvedInputs) {
      const iv = `${proposal}/input/${++i}`;
      set('inputValue', namedNode(iv));
      this.set(work, iv, RDF_TYPE, namedNode(`${NS.p}InputValue`), changes, false);
      this.set(work, iv, `${NS.p}forInput`, namedNode(input), changes, false);
      this.set(work, iv, `${NS.rdf}value`, value, changes, false);
    }
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work, this.shapesValidator());
    if (problems.length) {
      freeStore(work.store);
      throw new GatewayError(400, problems);
    }
    const result = this.commitPlanned(principal, proposal, `${NS.p}Create`, work, changes, [proposal]);
    const accountable = this.q(`SELECT ?person ?name WHERE { <${principal.person}> p:accountablePerson ?person . ?person rdfs:label ?name }`)[0];
    const identifier = this.q(`SELECT ?id WHERE { <${proposal}> p:identifier ?id }`)[0].id;
    return { ...result, proposedTo: { proposal, identifier, accountablePerson: accountable.person, accountablePersonName: accountable.name } };
  }

  /** Statements added and removed one by one, recorded as changes, for structure that holds several values. */
  private addStatement(work: Graph, s: string, p: string, o: Term, changes: Change[]) {
    const q = quad(namedNode(s), namedNode(p), o as oxigraph.Quad['object'], defaultGraph());
    if (work.store.has(q)) return;
    work.store.add(q);
    changes.push({ subject: s, property: p, newValue: o });
  }

  private removeStatement(work: Graph, s: string, p: string, o: Term, changes: Change[]) {
    const q = quad(namedNode(s), namedNode(p), o as oxigraph.Quad['object'], defaultGraph());
    if (!work.store.has(q)) return;
    work.store.delete(q);
    changes.push({ subject: s, property: p, oldValue: o });
  }

  /**
   * Apply structure change (spec 3.4, Structure changes): carries out a change set's operations on the working copy, with
   * their migration, moves each ontology they touch to its next version, and records the Turtle patch on the change set.
   */
  private applyStructure(work: Graph, changeSet: string, changes: Change[]) {
    const first = changes.length;
    const q = (query: string) => this.q(query, work);
    const local = (iri: string) => iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
    let level: 'patch' | 'minor' = 'patch';
    const touchedOntologies = new Set<string>();
    /** Subjects whose own ontology is named by what changed them, not by their namespace. */
    const elsewhere = new Set<string>();
    for (const op of this.operationsOf(changeSet, work)) {
      const kind = op.kind.slice(`${NS.p}OperationKind-`.length);
      if (kind === 'addValue') {
        level = 'minor';
        const words = op.label.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
        const camel = words.map((w: string, i: number) => (i ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join('') || 'value';
        let value = `${op.set}-${camel}`;
        for (let n = 2; ask(work.store, `ASK { <${value}> ?p ?o }`); n++) value = `${op.set}-${camel}${n}`;
        const members = q(`SELECT ?v ?order WHERE { ?v skos:inScheme <${op.set}> OPTIONAL { ?v p:order ?order } }`);
        const order = Math.max(0, ...members.map((m) => Number(m.order ?? 0))) + 1;
        let identifier = local(value);
        if (ask(work.store, `ASK { ?x p:identifier "${identifier}" }`)) identifier = `${changeSet.split('/').pop()}:${identifier}`;
        this.addStatement(work, value, RDF_TYPE, namedNode(`${NS.skos}Concept`), changes);
        this.addStatement(work, value, `${NS.skos}inScheme`, namedNode(op.set), changes);
        this.addStatement(work, value, `${NS.skos}prefLabel`, literal(op.label.trim()), changes);
        this.addStatement(work, value, `${NS.p}order`, literal(String(order), namedNode(`${NS.xsd}integer`)), changes);
        this.addStatement(work, value, `${NS.p}identifier`, literal(identifier), changes);
        this.addStatement(work, op.op, `${NS.p}createdValue`, namedNode(value), changes);
        // Every shape that allows each value of the set now allows this one too. Shapes that allow only some, such as a
        // precondition's, are left as they are: the impact names them.
        const all = new Set(members.map((m) => m.v));
        for (const { list } of q(`SELECT DISTINCT ?list WHERE { ?ps sh:path ?dim ; sh:in ?list . ?dim p:valuesFrom <${op.set}> }`)) {
          const listed = new Set(q(`SELECT ?v WHERE { <${list}> rdf:rest*/rdf:first ?v }`).map((r) => r.v));
          if (listed.size !== all.size || [...all].some((v) => !listed.has(v))) continue;
          const last = q(`SELECT ?node WHERE { <${list}> rdf:rest* ?node . ?node rdf:rest rdf:nil }`)[0].node;
          let node = `${last}-rest`;
          for (let n = 2; ask(work.store, `ASK { <${node}> ?p ?o }`); n++) node = `${last}-rest-${n}`;
          this.removeStatement(work, last, `${NS.rdf}rest`, namedNode(`${NS.rdf}nil`), changes);
          this.addStatement(work, last, `${NS.rdf}rest`, namedNode(node), changes);
          this.addStatement(work, node, `${NS.rdf}first`, namedNode(value), changes);
          this.addStatement(work, node, `${NS.rdf}rest`, namedNode(`${NS.rdf}nil`), changes);
        }
      } else if (kind === 'relabel') {
        for (const { l } of q(`SELECT ?l WHERE { <${op.value}> skos:prefLabel ?l }`)) this.removeStatement(work, op.value, `${NS.skos}prefLabel`, literal(l), changes);
        this.addStatement(work, op.value, `${NS.skos}prefLabel`, literal(op.label.trim()), changes);
      } else if (kind === 'changeDefaults') {
        level = 'minor';
        this.changeDefaults(work, op.role, op.variant, changes);
        elsewhere.add(op.role);
        // A role is declared in its template's roles ontology, beside the terms of its namespace.
        const ns = op.role.slice(0, Math.max(op.role.lastIndexOf('#'), op.role.lastIndexOf('/')));
        const declared = q(`SELECT ?o WHERE { ?o a owl:Ontology FILTER(STR(?o) = "${ns}/roles") }`)[0]?.o;
        if (declared) touchedOntologies.add(declared);
      } else if (kind === 'mapOutsideGrant') {
        this.mapOutsideGrant(work, op.system, op.grantName, (op.mapsTo ?? '').split(/\s+/).filter(Boolean), changes);
      } else if (kind === 'changeBriefing') {
        level = 'minor';
        const draft = this.draftOf(op.draft);
        const moved = this.overviewMoved(draft);
        if (moved.length) throw new GatewayError(400, moved);
        const at = changes.length;
        // Checked again as it is applied: the ontology and what the role may read can have changed since it was sent.
        const { problems } = this.writeOverview(work, draft, this.drafterOf(changeSet), changes);
        const wrong = [...problems.draft, ...problems.questions.flat()];
        if (wrong.length) throw new GatewayError(400, wrong);
        // Briefings are declared in their own ontology, where a world keeps one, or else in the world's.
        const { namespace } = this.world();
        const declared = q(`SELECT ?o WHERE { ?o a owl:Ontology FILTER(STR(?o) = "${namespace.replace(/[#/]$/, '')}/briefings") }`)[0]?.o ?? q(`SELECT ?o WHERE { ?o a owl:Ontology ; p:namespace ?n }`)[0]?.o;
        if (declared) touchedOntologies.add(declared);
        for (const c of changes.slice(at)) elsewhere.add(c.subject);
      } else if (kind === 'deprecate') {
        level = 'minor';
        this.set(work, op.value, `${NS.p}valueStatus`, namedNode(`${NS.p}ValueStatus-deprecated`), changes);
        this.set(work, op.value, `${NS.owl}deprecated`, literal('true', namedNode(`${NS.xsd}boolean`)), changes);
        this.set(work, op.value, `${NS.p}replacedBy`, namedNode(op.replacement), changes);
        // The migration: every object holding the value along a state dimension moves to its replacement.
        for (const { o, dim } of q(`SELECT ?o ?dim WHERE { ?o ?dim <${op.value}> . ?dim a p:StateDimension }`)) {
          this.removeStatement(work, o, dim, namedNode(op.value), changes);
          this.addStatement(work, o, dim, namedNode(op.replacement), changes);
        }
      }
    }
    // Each ontology whose terms changed moves to its next version: a relabel is a patch, an added value, a deprecation or a new version of a briefing a minor version.
    const subjects = new Set(changes.slice(first).map((c) => c.subject).filter((x) => !elsewhere.has(x)));
    const versions: string[] = [];
    for (const o of q(`SELECT ?o ?v ?title WHERE { ?o a owl:Ontology ; owl:versionInfo ?v OPTIONAL { ?o dcterms:title ?title } }`)) {
      if (!touchedOntologies.has(o.o) && ![...subjects].some((s) => s.startsWith(`${o.o}#`))) continue;
      const [major, minor, patch] = o.v.split('.').map(Number);
      const next = level === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
      this.set(work, o.o, `${NS.owl}versionInfo`, literal(next), changes);
      this.set(work, o.o, `${NS.owl}versionIRI`, namedNode(`${o.o}/${next}`), changes);
      versions.push(`${o.title ?? o.o} ${o.v} → ${next}`);
    }
    for (const v of versions) this.addStatement(work, changeSet, `${NS.p}versionChange`, literal(v), changes);
    this.set(work, changeSet, `${NS.p}patch`, literal(turtlePatch(changes.slice(first).filter((c) => c.subject !== changeSet))), changes);
  }

  /** The commit that applied a change set, and its changes to the structure and the graph, in order. */
  private appliedChanges(changeSet: string) {
    const commit = this.q(`SELECT ?c WHERE { GRAPH ?c { ?c p:target <${changeSet}> ; p:method p:ApplyChangeSet } } ORDER BY DESC(STRLEN(STR(?c))) DESC(STR(?c)) LIMIT 1`)[0]?.c;
    if (!commit) return [];
    const ops = new Set(this.operationsOf(changeSet).map((o) => o.op));
    const g = namedNode(commit);
    // Read as terms, not text, so each value comes back with its datatype.
    const one = (s: Term, p: string) => this.graph.store.match(s as oxigraph.Quad['subject'], namedNode(p), null, g)[0]?.object as Term | undefined;
    return (this.graph.store.match(g, namedNode(`${NS.p}change`), null, g) as oxigraph.Quad[])
      .map((q) => q.object)
      .map((ch) => ({ n: Number(ch.value.split('/').pop()), subject: one(ch as Term, `${NS.p}changedSubject`)!.value, property: one(ch as Term, `${NS.p}changedProperty`)!.value, old: one(ch as Term, `${NS.p}oldValue`), new: one(ch as Term, `${NS.p}newValue`) }))
      .sort((a, b) => a.n - b.n)
      .filter((r) => r.subject !== changeSet && !ops.has(r.subject));
  }

  /**
   * Roll back structure change (spec 3.7): the inverse of the commit that applied the change set, as new statements, so
   * history is never rewritten. Refused when a value it would remove is held by an object.
   */
  private rollBackStructure(work: Graph, changeSet: string, changes: Change[]) {
    const applied = this.appliedChanges(changeSet);
    if (!applied.length) throw new GatewayError(400, ['No commit applied this change set']);
    // An ontology another change has moved on since goes to its next version, never back to a number it had before.
    const movedOn = new Set(applied.filter((c) => c.property === `${NS.owl}versionInfo` && c.new && !work.store.has(quad(namedNode(c.subject), namedNode(c.property), c.new as oxigraph.Quad['object'], defaultGraph()))).map((c) => c.subject));
    for (const o of movedOn) {
      const now = this.q(`SELECT ?v WHERE { <${o}> owl:versionInfo ?v }`, work)[0]?.v;
      if (!now) continue;
      const [major, minor] = now.split('.').map(Number);
      const next = `${major}.${minor + 1}.0`;
      this.set(work, o, `${NS.owl}versionInfo`, literal(next), changes);
      this.set(work, o, `${NS.owl}versionIRI`, namedNode(`${o}/${next}`), changes);
    }
    const versionTerms = [`${NS.owl}versionInfo`, `${NS.owl}versionIRI`];
    for (const c of [...applied].reverse()) {
      if (movedOn.has(c.subject) && versionTerms.includes(c.property)) continue;
      if (c.new) this.removeStatement(work, c.subject, c.property, c.new, changes);
      if (c.old) this.addStatement(work, c.subject, c.property, c.old, changes);
    }
    // A value the change set added, if objects now hold it, cannot simply go.
    const removed = applied.filter((c) => c.property === RDF_TYPE && c.new?.value === `${NS.skos}Concept`).map((c) => c.subject);
    const problems: string[] = [];
    for (const value of removed) {
      const label = this.q(`SELECT ?l WHERE { <${value}> skos:prefLabel ?l }`)[0]?.l ?? value;
      const holders = this.q(`SELECT ?id WHERE { ?o ?dim <${value}> . ?dim a p:StateDimension . ?o p:identifier ?id } ORDER BY ?id`, work).map((r) => r.id);
      if (holders.length) problems.push(`${holders.join(', ')} ${holders.length === 1 ? 'holds' : 'hold'} ${label}, which rolling back would remove. Move ${holders.length === 1 ? 'it' : 'them'} first.`);
    }
    // A role's defaults cannot go back once a holding of the role or its variants has changed since: the inverse would
    // change what that holding grants (spec 3.7, Rolled back as a new change).
    const appliedIn = Number(this.q(`SELECT ?c WHERE { GRAPH ?c { ?c p:target <${changeSet}> ; p:method p:ApplyChangeSet } } ORDER BY DESC(STRLEN(STR(?c))) DESC(STR(?c)) LIMIT 1`)[0]?.c.split('/').pop());
    for (const op of this.operationsOf(changeSet).filter((o) => o.role)) {
      const since = this.q(`SELECT DISTINCT ?c ?id WHERE { GRAPH ?c { ?c a p:Commit ; p:change ?ch . ?ch p:changedSubject ?h }
          ?h a p:Holding ; p:identifier ?id . { ?h p:holds/p:variantOf <${op.role}> } UNION { ?h p:holds <${op.role}> } }`)
        .filter((r) => Number(r.c.split('/').pop()) > appliedIn)
        .map((r) => r.id);
      const ids = [...new Set(since)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      if (ids.length) problems.push(`${ids.join(', ')} ${ids.length === 1 ? 'has' : 'have'} changed since this change set was applied, so rolling it back would change what ${ids.length === 1 ? 'it grants' : 'they grant'}.`);
    }
    // A version of a briefing cannot go once another has been made from it (spec 3.3, Briefings, Rolled back).
    for (const c of applied.filter((x) => x.property === `${NS.p}versionOfBriefing` && x.new)) {
      const later = this.q(`SELECT ?n WHERE { ?v p:versionOfBriefing <${c.new!.value}> ; p:briefingVersion ?n FILTER(?v != <${c.subject}>) }`).filter((v) => {
        const [mine, theirs] = [this.q(`SELECT ?n WHERE { <${c.subject}> p:briefingVersion ?n }`)[0]?.n ?? '', v.n];
        return theirs.localeCompare(mine, 'en', { numeric: true }) > 0;
      });
      if (later.length) problems.push(`Version ${later.map((v) => v.n).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(', ')} of ${this.labelIn(c.new!.value)} was made from it. Roll that back first.`);
    }
    if (problems.length) throw new GatewayError(400, problems);
    this.set(work, changeSet, `${NS.p}patch`, undefined, changes);
  }

  /**
   * The impact of a change set (spec 3.7, Impact before approval): its operations tried on a working copy, every object
   * validated against the changed structure, and everything that refers to what changes.
   */
  async structureImpact(changeSet: string, direction: 'apply' | 'rollBack'): Promise<StructureImpact> {
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    const refused: string[] = [];
    try {
      if (direction === 'apply') this.applyStructure(work, changeSet, changes);
      else this.rollBackStructure(work, changeSet, changes);
    } catch (error) {
      if (error instanceof GatewayError) refused.push(...error.reasons);
      else throw error;
    }
    work.dataset = defaultGraphDataset(work.store);
    // Structure is named as people read it; objects by their identifiers.
    const label = (iri: string, graph: Graph = work) =>
      this.q(`SELECT ?l WHERE { { <${iri}> skos:prefLabel ?l } UNION { <${iri}> rdfs:label ?l FILTER NOT EXISTS { <${iri}> skos:prefLabel ?x } } } LIMIT 1`, graph)[0]?.l ?? iri.split(/[#/]/).pop()!;
    const identifier = (iri: string) => this.q(`SELECT ?id WHERE { <${iri}> p:identifier ?id }`, work)[0]?.id ?? iri;
    const lines: string[] = [];
    for (const op of this.operationsOf(changeSet)) {
      const kind = op.kind.slice(`${NS.p}OperationKind-`.length);
      const set = op.set ?? (op.value ? this.q(`SELECT ?s WHERE { <${op.value}> skos:inScheme ?s }`)[0]?.s : undefined);
      const verb = direction === 'apply' ? { addValue: 'adds', relabel: 'relabels', deprecate: 'deprecates' } : { addValue: 'removes', relabel: 'relabels back', deprecate: 'restores' };
      if (kind === 'addValue') lines.push(`${label(set, this.graph)}: ${verb.addValue} ${op.label}`);
      if (kind === 'relabel') lines.push(`${label(set, this.graph)}: ${verb.relabel} ${label(op.value, this.graph)} as ${direction === 'apply' ? op.label : label(op.value, this.graph)}`);
      if (kind === 'deprecate') lines.push(`${label(set, this.graph)}: ${verb.deprecate} ${label(op.value, this.graph)}${direction === 'apply' ? `, replaced by ${label(op.replacement, this.graph)}` : ''}`);
      if (kind === 'mapOutsideGrant') {
        const systemName = this.q(`SELECT ?n WHERE { <${op.system}> p:outsideSystemName ?n }`)[0]?.n ?? op.system;
        const before = this.outsideGrants(op.system).get(op.grantName);
        const count = (op.mapsTo ?? '').split(/\s+/).filter(Boolean).length;
        lines.push(direction === 'apply'
          ? `${systemName}: ${op.grantName} ${before ? 'is mapped again, to' : 'is mapped to'} ${count} permission${count === 1 ? '' : 's'}`
          : `${systemName}: ${op.grantName} goes back to what it meant before, or is no longer mapped`);
        // The people of earlier imports who hold the grant read differently (spec 3.3, Both directions).
        for (const r of this.q(`SELECT DISTINCT ?name ?id WHERE { ?line p:importedIn ?i ; p:outsideGrantName ?g ; p:importedPerson/rdfs:label ?name . ?i p:importOf <${op.system}> ; p:identifier ?id
            FILTER(STR(?g) = ${JSON.stringify(op.grantName)}) } ORDER BY ?name ?id`)) {
          lines.push(`${r.name}, imported in ${r.id}: holds ${op.grantName}, so an import reads them differently`);
        }
      }
      if (kind === 'changeBriefing') lines.push(...this.overviewImpact(op, direction));
      if (kind === 'changeDefaults') {
        lines.push(direction === 'apply'
          ? `${label(op.role, this.graph)}: its defaults become the permissions of ${label(op.variant, this.graph)}. Nobody's access changes.`
          : `${label(op.role, this.graph)}: its defaults go back to what they were. Nobody's access changes.`);
      }
    }
    // A role's defaults: each variant merged, back in use or labelled again, and each holding that now holds another role
    // or variant with the same permissions (spec 3.3, Learning from variants).
    for (const c of changes.filter((x) => x.property === `${NS.p}mergedInto`)) {
      lines.push(c.newValue ? `${label(c.subject, this.graph)} merges into ${label(c.newValue.value, this.graph)}` : `${label(c.subject, this.graph)} is in use again`);
    }
    for (const c of changes.filter((x) => x.property === `${NS.rdfs}label` && x.newValue && ask(work.store, `ASK { <${x.subject}> a p:Variant }`))) {
      const was = changes.find((o) => o.subject === c.subject && o.property === c.property && o.oldValue)?.oldValue?.value;
      lines.push(was ? `${was} is now labelled ${c.newValue!.value}` : `New variant: ${c.newValue!.value}`);
    }
    for (const c of changes.filter((x) => x.property === `${NS.p}holds` && x.newValue)) {
      const holder = this.q(`SELECT ?n WHERE { <${c.subject}> p:holder/rdfs:label ?n }`, work)[0]?.n;
      lines.push(`${identifier(c.subject)}${holder ? ` (${holder})` : ''}: now holds ${label(c.newValue!.value)}, with the same permissions`);
    }
    // Objects whose state moves: a change along a state dimension of an object with an identifier.
    const moves = changes
      .filter((c) => c.newValue && ask(work.store, `ASK { <${c.property}> a p:StateDimension }`) && ask(work.store, `ASK { <${c.subject}> p:identifier ?i ; a ?t . ?t a p:ObjectType FILTER NOT EXISTS { ?t p:inDomain p:Structure } }`))
      .map((c) => {
        const removed = changes.find((o) => o.subject === c.subject && o.property === c.property && o.oldValue);
        return { identifier: identifier(c.subject), from: removed?.oldValue ? label(removed.oldValue.value, this.graph) : '', to: label(c.newValue!.value) };
      });
    const problems = refused.length ? [] : await validateData(work);
    const identifierOf = (problem: string) => {
      const [focus, ...rest] = problem.split(': ');
      return `${this.q(`SELECT ?id WHERE { <${focus}> p:identifier ?id }`, work)[0]?.id ?? focus}: ${rest.join(': ')}`;
    };
    // What refers to the value sets touched, or their values: preconditions, effects, metrics and titles.
    const sets = this.valueSetsTouched(changeSet);
    const refersTo = new Set<string>();
    for (const set of sets) {
      const values = `{ ?v skos:inScheme <${set}> }`;
      for (const { m } of this.q(`SELECT DISTINCT ?m WHERE { ?m p:precondition ?pre . ?pre (sh:property|sh:node|sh:and/rdf:rest*/rdf:first)* ?ps .
          { ?ps sh:in/rdf:rest*/rdf:first ?v } UNION { ?ps sh:hasValue ?v } ${values} }`)) refersTo.add(`Method ${label(m, this.graph)}: its precondition allows only some of these values`);
      for (const { m } of this.q(`SELECT DISTINCT ?m WHERE { ?m p:effect ?e . ?e p:value ?v ${values} }`)) refersTo.add(`Method ${label(m, this.graph)}: sets one of these values`);
      for (const { m } of this.q(`SELECT DISTINCT ?m WHERE { ?m a p:Metric ; p:inState ?v ${values} }`)) refersTo.add(`Metric ${label(m, this.graph)}: counts one of these values`);
      for (const { d, t } of this.q(`SELECT ?d ?t WHERE { ?d p:valuesFrom <${set}> ; p:dimensionOf ?t }`)) {
        const prefixed = Object.entries(NS).find(([, ns]) => d.startsWith(ns));
        const name = prefixed ? `{${prefixed[0]}:${d.slice(prefixed[1].length)}` : undefined;
        if (name && this.q(`SELECT ?tt WHERE { <${t}> p:titleTemplate ?tt }`)[0]?.tt.includes(name)) refersTo.add(`Titles of ${label(t, this.graph)}`);
        refersTo.add(`State ${label(d, this.graph)} of ${label(t, this.graph)}: wherever its values are shown or chosen`);
      }
    }
    const versions = changes
      .filter((c) => c.property === `${NS.owl}versionInfo` && c.newValue)
      .map((c) => {
        const old = changes.find((o) => o.subject === c.subject && o.property === c.property && o.oldValue);
        const title = this.q(`SELECT ?t WHERE { <${c.subject}> dcterms:title ?t }`)[0]?.t ?? c.subject;
        return `${title} ${old?.oldValue?.value ?? ''} → ${c.newValue!.value}`;
      });
    const impact = { structure: lines, moves, notConforming: [...refused, ...problems.map(identifierOf)], refersTo: [...refersTo].sort(), versions };
    freeStore(work.store);
    return impact;
  }

  /** What changing an overview does, in sentences: which version is used, by whom, and what it asks that the one before did not. */
  private overviewImpact(op: Record<string, string>, direction: 'apply' | 'rollBack'): string[] {
    const draft = this.draftOf(op.draft);
    const things = this.typeLabels(op.briefed).pluralLabel;
    const role = this.labelIn(op.briefedRole);
    const own = briefingOf(this.graph.store, op.briefed, op.briefedRole);
    if (direction === 'rollBack') {
      const before = own?.versions.at(-2);
      return [before ? `${things} for the ${role}: ${own!.label} goes back to version ${before.number}` : `${things} for the ${role}: ${own?.label ?? 'its briefing'} goes, and what everyone else is given is used`];
    }
    const now = this.givenNow(op.briefed, op.briefedRole);
    const latest = own?.versions.at(-1);
    const [major, minor] = (latest?.number ?? '').split('.').map(Number);
    const next = latest ? `${major}.${(minor || 0) + 1}` : '1.0';
    const lines = [own && latest
      ? `${things} for the ${role}: ${own.label} goes from version ${latest.number} to ${next}`
      : `${things} for the ${role}: a first version of its own, in place of ${now?.label ?? 'nothing'}`];
    const others = (own?.roles ?? []).filter((r) => r !== op.briefedRole).map((r) => this.labelIn(r));
    if (others.length) lines.push(`Also for the ${others.join(' and the ')}, whose briefing it is too`);
    if (now && !now.reference) {
      const { added, removed, changed, reordered } = questionChanges(now.questions.map(asDraftQuestion), draft.questions);
      if (added.length) lines.push(`Adds: ${added.join('; ')}`);
      if (removed.length) lines.push(`Takes out: ${removed.join('; ')}`);
      if (changed.length) lines.push(`Changes: ${changed.join('; ')}`);
      if (reordered) lines.push('Puts its questions in another order');
      if (draft.guidance !== (this.q(`SELECT ?g WHERE { <${now.version}> p:guidance ?g } LIMIT 1`)[0]?.g ?? '')) lines.push('Changes its guidance');
    } else {
      for (const tier of DRAFT_TIERS) {
        const asked = draft.questions.filter((q) => q.tier === tier).map((q) => q.label);
        if (asked.length) lines.push(`${this.labelIn(`${NS.p}Tier-${tier}`)}: ${asked.join('; ')}`);
      }
    }
    if (own?.pinned) lines.push(`Version ${own.versions.find((v) => v.version === own.pinned)?.number ?? ''} is pinned, so ${next} is not used until the pin is moved`);
    return lines;
  }

  // ---------------------------------------------------------------- skills (spec 3.3, Skills)

  /** How many turns a skill's model may take, tool calls included. */
  static readonly SKILL_STEPS = 12;

  /**
   * Propose with skills (spec 3.3, Skills): runs the approved skills that serve a method on an object or a set, as the
   * principal, with the connected model or by each skill's reference procedure. Each proposal is recorded before it is
   * returned, and changes nothing.
   */
  async propose(principal: Principal, ids: string[], method: string): Promise<SkillProposals> {
    this.authorize(principal);
    if (!ids.length) throw new GatewayError(400, ['Give the object or the set']);
    const objects = ids.map((id) => this.resolveFor(principal, id));
    const onSet = ask(this.graph.store, `ASK { <${method}> p:onSet true }`);
    if (onSet) {
      const blocks = await this.setBlocks(principal, objects, method);
      if (blocks.length) throw new GatewayError(400, blocks);
    } else {
      if (objects.length !== 1) throw new GatewayError(400, ['This method acts on one object']);
      const { type } = this.typeOf(objects[0]);
      if (!this.canRead(principal, type)) throw new GatewayError(403, ['Your role cannot read this object']);
      if (!ask(this.graph.store, `ASK { <${method}> a p:Method ; p:appliesTo <${type}> }`)) throw new GatewayError(400, ['This method does not apply to this object']);
      if (!this.capacities(principal, method, objects[0]).length) throw new GatewayError(403, ['Your role cannot run this method']);
    }

    const result: SkillProposals = { proposals: [], notRun: [] };
    for (const skill of this.skillsFor(principal, method)) {
      const model = this.options.skillModel;
      let made: MadeProposal | undefined;
      let failure: { error: unknown } | undefined;
      if (model) {
        try {
          made = await this.proposeWithModel(principal, skill, method, objects, model);
        } catch (error) {
          console.warn(`The skill model could not run ${skill.label}.`, error instanceof Error ? error.message : error);
          failure = { error };
        }
      }
      if (!made && skill.procedure) {
        const outcome = this.runProcedure(principal, skill, method, objects);
        if ('reason' in outcome) {
          result.notRun.push({ skill: skill.skill, label: skill.label, reason: outcome.reason });
          continue;
        }
        made = { ...outcome, ranBy: { procedure: skill.procedureLabel! }, ...(failure ? { fellBack: withCause('The model could not propose, so the reference procedure ran instead.', failure.error) } : {}) };
      }
      if (!made) {
        result.notRun.push({ skill: skill.skill, label: skill.label, reason: failure ? withCause('The model could not propose, and this skill has no reference procedure.', failure.error) : 'No model is connected, and this skill has no reference procedure.' });
        continue;
      }
      result.proposals.push(await this.recordProposal(principal, skill, method, objects, made));
    }
    return result;
  }

  /** The skills a composition names, so the experience asks for proposals only when there are any. */
  private skillsOffered(principal: Principal, method: string): { skills?: { skill: string; label: string }[] } {
    const skills = this.skillsFor(principal, method).map((s) => ({ skill: s.skill, label: s.label }));
    return skills.length ? { skills } : {};
  }

  /** The approved skills that serve a method and that the principal's role may use. */
  private skillsFor(principal: Principal, method: string): SkillRow[] {
    const today = this.now().toISOString().slice(0, 10);
    return this.q(`SELECT ?skill ?label ?version ?instructions ?procedure ?procedureLabel ?recommends WHERE {
        ?skill a p:Skill ; p:serves <${method}> ; rdfs:label ?label ; p:skillVersion ?version ; p:approvedOn ?approved ; p:instructions ?instructions .
        FILTER(STR(?approved) <= "${today}")
        FILTER NOT EXISTS { ?skill p:asks true }
        FILTER(NOT EXISTS { ?skill p:usableBy ?r } || EXISTS { ${this.rolesValues(principal, '?held')} ?skill p:usableBy ?held })
        OPTIONAL { ?skill p:referenceProcedure ?procedure . ?procedure rdfs:label ?procedureLabel }
        OPTIONAL { ?skill p:recommends ?recommends } } ORDER BY ?label`)
      .filter((s) => this.options.skillModel || s.procedure)
      .map((s) => ({ skill: s.skill, label: s.label, version: s.version, instructions: s.instructions, procedure: s.procedure, procedureLabel: s.procedureLabel, recommends: s.recommends === 'true', inputs: this.proposedInputs(s.skill, method) }));
  }

  /** The method's inputs a skill proposes, in the method's order. */
  private proposedInputs(skill: string, method: string) {
    const proposed = new Set(this.q(`SELECT ?i WHERE { <${skill}> p:proposesInput ?i }`).map((r) => r.i));
    const among = new Set(this.q(`SELECT ?i WHERE { <${method}> p:input ?i . ?i p:amongSet true }`).map((r) => r.i));
    return this.inputs(method)
      .filter((i) => proposed.has(i.input))
      .map((i) => ({ input: i.input, name: i.name, label: i.label, datatype: i.datatype, among: among.has(i.input) }));
  }

  /** A reference procedure, run by the platform (spec 3.3, Skills): deterministic, and plain about what it does not judge. */
  private runProcedure(principal: Principal, skill: SkillRow, method: string, objects: string[]): Omit<MadeProposal, 'ranBy'> | { reason: string } {
    switch (skill.procedure) {
      case `${NS.p}ReuseRecordedInputs`:
        return this.reuseRecordedInputs(principal, skill, objects[0]);
      case `${NS.p}RankByComparison`:
        return this.rankByComparison(skill, method, objects);
      default:
        return { reason: 'This skill names a reference procedure the platform does not have.' };
    }
  }

  /** Reuse recorded inputs: the most recent result of the object, or else of its siblings, and the values recorded on it. */
  private reuseRecordedInputs(principal: Principal, skill: SkillRow, object: string): Omit<MadeProposal, 'ranBy'> | { reason: string } {
    const p = this.q(`SELECT ?along ?siblings ?latest WHERE { <${skill.skill}> p:resultsAlong ?along ; p:latestBy ?latest . OPTIONAL { <${skill.skill}> p:siblingsAlong ?siblings } }`)[0];
    if (!p) return { reason: 'This skill does not say where its earlier results are.' };
    const hidden = this.hidden(principal);
    const sources = this.q(`SELECT ?input ?from WHERE { <${skill.skill}> p:inputSource ?s . ?s p:givesInput ?input ; p:readFrom ?from }`).filter((s) => !hidden.has(s.from));
    const wanted = skill.inputs.filter((i) => sources.some((s) => s.input === i.input));
    const known = sources.map((s) => `<${s.from}>`).join(' ');
    const latest = (of: string) =>
      this.q(`SELECT ?result ?of ?at WHERE { ?result <${p.along}> ?of ; <${p.latest}> ?at ; p:identifier ?id . VALUES ?of { ${of} }
          FILTER EXISTS { ?result ?prop ?v VALUES ?prop { ${known} } } } ORDER BY DESC(?at) DESC(?id) LIMIT 1`)[0];
    const self = this.summary(object);
    let found = latest(`<${object}>`);
    let fromSibling = false;
    if (!found && p.siblings) {
      const siblings = this.q(`SELECT DISTINCT ?s WHERE { <${object}> <${p.siblings}> ?parent . ?s <${p.siblings}> ?parent ; a <${self.type}> FILTER(?s != <${object}>) }`).map((r) => `<${r.s}>`);
      if (siblings.length) found = latest(siblings.join(' '));
      fromSibling = Boolean(found);
    }
    const resultLabel = this.q(`SELECT ?l WHERE { <${p.along}> rdfs:domain ?t . ?t rdfs:label ?l }`)[0]?.l;
    if (!found || hidden.has(this.typeOf(found.result).type)) {
      return { reason: `Nothing earlier to reuse: no ${(resultLabel ?? 'result').toLowerCase()} of ${self.identifier}${p.siblings ? ' or of the others alongside it' : ''} has these values recorded.` };
    }
    const result = this.summary(found.result);
    const of = this.summary(found.of);
    const cite = [{ iri: result.iri, identifier: result.identifier }];
    const values = wanted.flatMap((i) => {
      const from = sources.find((s) => s.input === i.input)!.from;
      const v = this.q(`SELECT ?v WHERE { <${found.result}> <${from}> ?v }`)[0]?.v;
      if (v === undefined || !/^-?\d+(\.\d+)?$/.test(v)) return [];
      const value = String(Number(v));
      return [{ name: i.name, label: i.label, value, valueLabel: value, restsOn: cite }];
    });
    if (!values.length) return { reason: `${result.identifier} has none of these values recorded.` };
    const asOf = this.dateLabel(found.at);
    const what = `${result.identifier}, the most recent ${result.typeLabel.toLowerCase()} of ${of.identifier}`;
    const reasoning = fromSibling
      ? `${self.identifier} has none of its own yet, so these are carried over from ${what}, which sits alongside it${asOf ? `, as of ${asOf}` : ''}. The reference procedure does not judge what ${self.identifier} changes: check each value against it.`
      : `Carried over from ${what}${asOf ? `, as of ${asOf}` : ''}. The reference procedure does not judge what has changed since: check each value.`;
    return { values, reasoning, restsOn: cite };
  }

  /** Rank by comparison: the fewest urgent cells, then the fewest missing; none on a tie. */
  private rankByComparison(skill: SkillRow, method: string, objects: string[]): Omit<MadeProposal, 'ranBy'> | { reason: string } {
    const comparison = this.comparison(method, objects)?.comparison;
    const chosen = skill.inputs.find((i) => i.among);
    if (!comparison || !chosen) return { reason: 'This set method has no comparison to rank by.' };
    const summaries = objects.map((o) => this.summary(o));
    const ranked = summaries.map((s, column) => {
      const urgent = comparison.rows.filter((r) => r.cells[column]?.urgent);
      const missing = comparison.rows.filter((r) => !r.cells[column]);
      return { s, urgent, missing, cells: comparison.rows.flatMap((r) => (r.cells[column] ? [r.cells[column]!] : [])) };
    });
    const order = [...ranked].sort((a, b) => a.urgent.length - b.urgent.length || a.missing.length - b.missing.length);
    const describe = (r: (typeof ranked)[number]) => {
      const flagged = r.urgent.map((row) => `${row.label}${row.cells[ranked.indexOf(r)]?.status ? ` ${row.cells[ranked.indexOf(r)]!.status!.split(': ').pop()}` : ''}`);
      const parts = [flagged.length ? flagged.join(', ') : 'none flagged'];
      if (r.missing.length) parts.push(`${r.missing.length} missing`);
      return `${r.s.identifier}: ${parts.join('; ')}`;
    };
    const cite = (r: (typeof ranked)[number]) => r.urgent.map((row) => row.cells[ranked.indexOf(r)]!.identifier);
    const restsOn = [...new Set([...summaries.map((s) => s.identifier), ...ranked.flatMap(cite)])].map((identifier) => ({ iri: this.resolve(identifier), identifier }));
    const counted = `Counted from the comparison alone: it does not weigh by how much a value misses, nor the budget or other signals.`;
    const [first, second] = order;
    if (second && first.urgent.length === second.urgent.length && first.missing.length === second.missing.length) {
      const tied = order.filter((r) => r.urgent.length === first.urgent.length && r.missing.length === first.missing.length);
      return { values: [], reasoning: `No recommendation: ${tied.map((r) => r.s.identifier).join(' and ')} tie. ${ranked.map(describe).join('. ')}. ${counted}`, restsOn };
    }
    const others = order.slice(1);
    const lead = first.urgent.length
      ? `${first.s.identifier} has the fewest flagged in the comparison.`
      : `${first.s.identifier} is the only one with nothing flagged in the comparison.`;
    const reasoning = `${lead} ${[...(first.urgent.length || first.missing.length ? [first] : []), ...others].map(describe).join('. ')}. ${counted}`;
    const value = { name: chosen.name, label: chosen.label, value: first.s.iri, valueLabel: `${first.s.identifier} · ${first.s.title}`, restsOn: [{ iri: first.s.iri, identifier: first.s.identifier }, ...cite(first).map((identifier) => ({ iri: this.resolve(identifier), identifier }))] };
    return { values: [value], recommended: { iri: first.s.iri, identifier: first.s.identifier }, reasoning, restsOn };
  }

  /** A skill run by the connected model, through the gateway's read-only tools as the principal. Every value is checked. */
  private async proposeWithModel(principal: Principal, skill: SkillRow, method: string, objects: string[], model: SkillModel): Promise<MadeProposal> {
    const seen = new Map<string, string>();
    const toolbox = { tools: [...ASK_TOOLS, PROPOSAL_TOOL], run: (name: string, input: unknown) => this.runAskTool(principal, name, input, seen) };
    const records = [];
    for (const o of objects) records.push((await this.runAskTool(principal, 'read_object', { identifier: this.summary(o).identifier }, seen)).content);
    const methodLabel = this.q(`SELECT ?l ?c WHERE { <${method}> rdfs:label ?l OPTIONAL { <${method}> rdfs:comment ?c } }`)[0];
    const set = objects.map((o) => this.summary(o));
    const reply = await model.propose({
      instructions: skill.instructions,
      method: `${methodLabel.l}${methodLabel.c ? `: ${methodLabel.c}` : ''}`,
      inputs: skill.inputs.map((i) => ({ name: i.name, label: i.label, kind: i.among ? 'object' : 'number' })),
      ...(skill.recommends ? { recommendAmong: set.map((s) => s.identifier) } : {}),
      context: this.askContext(principal),
      records,
      toolbox,
      maxSteps: Gateway.SKILL_STEPS,
    });
    // Only objects read for this proposal may be cited; only values an input would take are kept.
    const cited = (ids: string[]) => [...new Set(ids.map(normalize))].flatMap((id) => (seen.has(id) ? [{ iri: seen.get(id)!, identifier: this.summary(seen.get(id)!).identifier }] : []));
    const ofSet = (id: string) => set.find((s) => normalize(s.identifier) === normalize(id));
    const values = skill.inputs.flatMap((i) => {
      const given = reply.values.find((v) => v.name === i.name);
      if (!given) return [];
      if (i.among) {
        const s = ofSet(given.value);
        return s ? [{ name: i.name, label: i.label, value: s.iri, valueLabel: `${s.identifier} · ${s.title}`, restsOn: cited(given.restsOn) }] : [];
      }
      if (!/^-?\d+(\.\d+)?$/.test(given.value)) return [];
      if (i.datatype === `${NS.xsd}integer` && !/^-?\d+$/.test(given.value)) return [];
      return [{ name: i.name, label: i.label, value: given.value, valueLabel: given.value, restsOn: cited(given.restsOn) }];
    });
    const recommendedSummary = skill.recommends && reply.recommended ? ofSet(reply.recommended) : undefined;
    // A recommendation and the choice it pre-fills are one and the same.
    const chosen = skill.inputs.find((i) => i.among);
    if (recommendedSummary && chosen && !values.some((v) => v.name === chosen.name)) {
      values.push({ name: chosen.name, label: chosen.label, value: recommendedSummary.iri, valueLabel: `${recommendedSummary.identifier} · ${recommendedSummary.title}`, restsOn: [] });
    }
    const recommended = recommendedSummary ?? (chosen ? set.find((s) => s.iri === values.find((v) => v.name === chosen.name)?.value) : undefined);
    if (!values.length && !recommended) throw new Error('The model proposed nothing that could be checked');
    return {
      values,
      ...(skill.recommends && recommended ? { recommended: { iri: recommended.iri, identifier: recommended.identifier } } : {}),
      reasoning: reply.reasoning,
      restsOn: cited(reply.restsOn),
      ranBy: { model: reply.model },
    };
  }

  /** Records a proposal before it is shown, through the queue like every write (spec 3.4, Skill proposals). */
  private recordProposal(principal: Principal, skill: SkillRow, method: string, objects: string[], made: MadeProposal, conversation?: string): Promise<ProposalView> {
    return this.enqueue(async () => {
      const proposal = `${this.dataNamespace}proposal/${this.proposalCount + 1}`;
      const at = this.now();
      const g = namedNode(proposal);
      const add = (s: string, p: string, o: Term) => quad(namedNode(s), namedNode(p), o, g);
      const quads = [
        add(proposal, RDF_TYPE, namedNode(`${NS.p}Proposal`)),
        add(proposal, `${NS.p}proposedBy`, namedNode(skill.skill)),
        add(proposal, `${NS.p}skillVersion`, literal(skill.version)),
        add(proposal, `${NS.p}method`, namedNode(method)),
        ...objects.map((o) => add(proposal, `${NS.p}proposalFor`, namedNode(o))),
        add(proposal, `${NS.prov}wasAssociatedWith`, namedNode(principal.person)),
        ...this.actedAs(principal, method, objects[0]).map((holding) => add(proposal, `${NS.p}actedAs`, namedNode(holding))),
        ...(principal.account ? [add(proposal, `${NS.p}signedInAs`, literal(principal.account))] : []),
        add(proposal, `${NS.p}ranBy`, literal('model' in made.ranBy ? made.ranBy.model : made.ranBy.procedure)),
        ...(made.fellBack ? [add(proposal, `${NS.p}fellBack`, literal(made.fellBack))] : []),
        add(proposal, `${NS.p}reasoning`, literal(made.reasoning)),
        ...made.restsOn.map((r) => add(proposal, `${NS.p}restsOn`, namedNode(r.iri))),
        ...(made.recommended ? [add(proposal, `${NS.p}recommended`, namedNode(made.recommended.iri))] : []),
        add(proposal, `${NS.prov}generatedAtTime`, xsdDateTime(at)),
        ...(conversation ? [add(proposal, `${NS.p}fromConversation`, namedNode(conversation))] : []),
        ...(made.draftedFrom ? [add(proposal, `${NS.p}draftedFrom`, literal(made.draftedFrom))] : []),
      ];
      (made.assumptions ?? []).forEach((a, n) => {
        const node = `${proposal}/assumption/${n + 1}`;
        quads.push(
          add(proposal, `${NS.p}assumption`, namedNode(node)),
          add(node, RDF_TYPE, namedNode(`${NS.p}Assumption`)),
          add(node, `${NS.p}order`, literal(String(n + 1), namedNode(`${NS.xsd}integer`))),
          add(node, `${NS.p}part`, literal(a.part)),
          add(node, `${NS.p}partLabel`, literal(a.label)),
          add(node, `${NS.p}assumed`, literal(a.assumed)),
        );
      });
      for (const v of made.values) {
        const input = skill.inputs.find((i) => i.name === v.name)!;
        const node = `${proposal}/value/${v.name}`;
        quads.push(
          add(proposal, `${NS.p}proposedValue`, namedNode(node)),
          add(node, RDF_TYPE, namedNode(`${NS.p}ProposedValue`)),
          add(node, `${NS.p}valueOf`, namedNode(input.input)),
          add(node, `${NS.p}proposedAs`, input.among ? namedNode(v.value) : literal(v.value, namedNode(input.datatype ?? `${NS.xsd}string`))),
          ...v.restsOn.map((r) => add(node, `${NS.p}restsOn`, namedNode(r.iri))),
          ...(v.quotes ?? []).map((q) => add(node, `${NS.p}quotes`, literal(q))),
        );
      }
      this.options.journal?.append('proposal', at, [], quads);
      for (const q of quads) this.graph.store.add(q);
      this.proposalCount++;
      return {
        proposal,
        skill: skill.skill,
        label: skill.label,
        version: skill.version,
        method,
        ranBy: made.ranBy,
        ...(made.fellBack ? { fellBack: made.fellBack } : {}),
        reasoning: made.reasoning,
        values: made.values,
        ...(made.recommended ? { recommended: made.recommended } : {}),
        restsOn: made.restsOn,
        generatedAt: at.toISOString(),
        ...(made.assumptions?.length ? { assumptions: made.assumptions.map((a) => ({ ...a, accepted: false })) } : {}),
        ...(made.draftedFrom ? { draftedFrom: made.draftedFrom } : {}),
      };
    });
  }

  /** What a commit records of the proposal it started from: each proposed input kept or changed, and the recommendation followed. */
  private proposalOutcome(proposalGiven: string, method: string, objects: string[], resolved: Map<string, Term>) {
    const proposal = proposalGiven.includes('://') ? proposalGiven : `${this.dataNamespace}proposal/${proposalGiven}`;
    const head = this.q(`SELECT ?method WHERE { GRAPH <${proposal}> { <${proposal}> a p:Proposal ; p:method ?method } }`)[0];
    if (!head) throw new GatewayError(400, [`No proposal ${proposalGiven}`]);
    if (head.method !== method) throw new GatewayError(400, ['This proposal was made for another method']);
    // Every assumption must be accepted or changed before its proposal is committed (spec 3.3, Settling each assumption).
    const unsettled = (this.proposalAssumptions(proposal) ?? []).filter((a) => !a.accepted);
    if (unsettled.length) throw new GatewayError(400, [`Accept or change each assumption first: ${unsettled.map((a) => a.label).join(', ')}`]);
    const forObjects = this.q(`SELECT ?o WHERE { GRAPH <${proposal}> { <${proposal}> p:proposalFor ?o } }`).map((r) => r.o);
    if (forObjects.length !== objects.length || objects.some((o) => !forObjects.includes(o))) throw new GatewayError(400, ['This proposal was made for other objects']);
    const proposed = this.q(`SELECT ?input ?name ?value WHERE { GRAPH <${proposal}> { <${proposal}> p:proposedValue ?v . ?v p:valueOf ?input ; p:proposedAs ?value } ?input p:inputName ?name } ORDER BY ?name`);
    const same = (a: string, b: string) => a === b || (/^-?\d+(\.\d+)?$/.test(a) && /^-?\d+(\.\d+)?$/.test(b) && Number(a) === Number(b));
    const kept = proposed.filter((p) => resolved.has(p.input) && same(resolved.get(p.input)!.value, p.value));
    const changed = proposed.filter((p) => !kept.includes(p));
    const recommended = this.q(`SELECT ?o WHERE { GRAPH <${proposal}> { <${proposal}> p:recommended ?o } }`)[0]?.o;
    return {
      proposal,
      kept: kept.map((p) => p.name),
      changed: changed.map((p) => p.name),
      keptInputs: kept.map((p) => p.input),
      changedInputs: changed.map((p) => p.input),
      ...(recommended ? { followedRecommendation: recommended === objects[0] } : {}),
    };
  }

  /** A date as people read it, such as Nov 19, 2026. */
  private dateLabel(value: string): string | undefined {
    const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? undefined : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }

  // ---------------------------------------------------------------- Talk it through (spec 3.3, Asking; 5.4)

  /**
   * Starts or carries on the principal's conversation with a method's asking skill on an object. A new conversation, or
   * one whose last word was the person's, asks the model what comes next.
   */
  async talk(principal: Principal, idOrIri: string, method: string): Promise<ConversationView> {
    const { object, skill } = await this.askingCheck(principal, idOrIri, method);
    let conversation = this.openConversation(principal, object, method);
    if (!conversation) conversation = await this.startConversation(principal, object, method, skill);
    const turns = this.turnsOf(conversation);
    // A draft the model could not finish is drafted again from what was given, not asked about.
    const undrafted = !turns.length && Boolean(this.givenOf(conversation)) && !this.latestProposal(conversation);
    if (!turns.length || turns[turns.length - 1].speaker === 'person') await this.nextTurn(principal, conversation, object, method, skill, undrafted ? { mustPropose: true } : {});
    return this.conversationView(conversation);
  }

  /** The person answers the skill's question in words; the skill asks its next, or proposes once it has enough. */
  async answer(principal: Principal, conversationId: string, text: string): Promise<ConversationView> {
    const conversation = this.conversationFor(principal, conversationId);
    const view = this.conversationView(conversation);
    if (view.status !== 'open') throw new GatewayError(400, [`This conversation is ${view.status}`]);
    const { skill } = await this.askingCheck(principal, view.object, view.method);
    const answer = text.trim();
    if (!answer) throw new GatewayError(400, ['Give an answer']);
    if (answer.length > ASKING_LIMITS.answer) throw new GatewayError(400, [`An answer is at most ${ASKING_LIMITS.answer} characters`]);
    if (view.turns.length && view.turns[view.turns.length - 1].speaker === 'person') throw new GatewayError(400, ['The skill has not answered yet. Ask for the conversation again.']);
    // The answer is kept before the model is asked, so a failure loses nothing the person said.
    await this.addTurns(conversation, [{ speaker: 'person', text: answer }]);
    await this.nextTurn(principal, conversation, view.object, view.method, skill);
    return this.conversationView(conversation);
  }

  /** Reads a conversation back, such as after a reload. Only the person whose conversation it is reads it. */
  conversation(principal: Principal, conversationId: string): ConversationView {
    return this.conversationView(this.conversationFor(principal, conversationId));
  }

  /** Discards a conversation: recorded, and nothing else changes. */
  async discardConversation(principal: Principal, conversationId: string): Promise<ConversationView> {
    const conversation = this.conversationFor(principal, conversationId);
    return this.enqueue(async () => {
      if (this.conversationView(conversation).status !== 'open') throw new GatewayError(400, ['This conversation is no longer open']);
      const c = namedNode(conversation);
      const removed = [quad(c, namedNode(`${NS.p}conversationStatus`), namedNode(`${NS.p}ConversationStatus-open`), c)];
      const added = [quad(c, namedNode(`${NS.p}conversationStatus`), namedNode(`${NS.p}ConversationStatus-discarded`), c)];
      this.options.journal?.append('conversation', this.now(), removed, added);
      for (const q of removed) this.graph.store.delete(q);
      for (const q of added) this.graph.store.add(q);
      return this.conversationView(conversation);
    });
  }

  /**
   * Where Talk it through starts (spec 5.4, Three ways in): the principal's conversation already under way, if any, and
   * whether a PDF may be given. Nothing is asked of the model.
   */
  async talkStart(principal: Principal, idOrIri: string, method: string): Promise<TalkStart> {
    const { object } = await this.askingCheck(principal, idOrIri, method);
    const open = this.openConversation(principal, object, method);
    const view = open ? this.conversationView(open) : undefined;
    return { ...(view && (view.turns.length || view.given) ? { conversation: view } : {}), documents: Boolean(this.options.askingModel?.readsDocuments) };
  }

  /**
   * Drafts from what the person has (spec 3.3, Starting from what the person has): a text, or a PDF as base64. It is kept,
   * the skill proposes in one go, and each part cites where it came from or is listed as an assumption.
   */
  async draftFrom(principal: Principal, idOrIri: string, method: string, given: { text?: string; file?: { name: string; data: string } }): Promise<ConversationView> {
    const { object, skill } = await this.askingCheck(principal, idOrIri, method);
    const kept = await this.keepGiven(given);
    let conversation = this.openConversation(principal, object, method);
    if (conversation) {
      const view = this.conversationView(conversation);
      if (view.questionsAnswered || view.given || view.proposal) throw new GatewayError(400, ['This is already under way: carry on with it, or discard it to start again']);
    } else conversation = await this.startConversation(principal, object, method, skill);
    await this.recordConversation(conversation, [
      [`${NS.p}givenKind`, literal(kept.view.kind)],
      [`${NS.p}draftedFrom`, literal(kept.location)],
      ...(kept.view.kind === 'text' ? [[`${NS.p}givenCharacters`, literal(String(kept.view.characters), namedNode(`${NS.xsd}integer`))] as [string, Term]] : []),
      ...(kept.view.kind === 'document' ? [[`${NS.p}givenName`, literal(kept.view.name)] as [string, Term]] : []),
      ...(kept.view.kind === 'document' && kept.view.pages ? [[`${NS.p}givenPages`, literal(String(kept.view.pages), namedNode(`${NS.xsd}integer`))] as [string, Term]] : []),
    ]);
    await this.nextTurn(principal, conversation, object, method, skill, { mustPropose: true });
    return this.conversationView(conversation);
  }

  /**
   * Settles one assumption of the conversation's proposal (spec 3.3, Settling each assumption): accepts it, changes it in
   * a sentence the skill revises the proposal from, or asks for help, which carries the conversation on about the
   * assumptions alone.
   */
  async settleAssumption(principal: Principal, conversationId: string, part: string, action: { accept: true } | { change: string } | { help: true }): Promise<ConversationView> {
    const conversation = this.conversationFor(principal, conversationId);
    const view = this.conversationView(conversation);
    if (view.status !== 'open') throw new GatewayError(400, [`This conversation is ${view.status}`]);
    const { skill } = await this.askingCheck(principal, view.object, view.method);
    const unsettled = (view.proposal?.assumptions ?? []).filter((a) => !a.accepted);
    if ('help' in action) {
      if (!unsettled.length) throw new GatewayError(400, ['Every assumption is settled']);
      if (view.settling) throw new GatewayError(400, ['The skill is already asking about the assumptions: answer its question']);
      await this.recordConversation(conversation, [[`${NS.p}settling`, literal('true', namedNode(`${NS.xsd}boolean`))]]);
      await this.addTurns(conversation, [{ speaker: 'person', text: 'Help me with the assumptions.' }]);
      await this.nextTurn(principal, conversation, view.object, view.method, skill);
      return this.conversationView(conversation);
    }
    const assumption = unsettled.find((a) => a.part === part);
    if (!assumption) throw new GatewayError(400, [(view.proposal?.assumptions ?? []).some((a) => a.part === part) ? 'That assumption is already accepted' : 'The proposal assumes nothing about that']);
    if ('accept' in action) {
      await this.recordConversation(conversation, [[`${NS.p}acceptedPart`, literal(part)]]);
      return this.conversationView(conversation);
    }
    const sentence = action.change.trim();
    if (!sentence) throw new GatewayError(400, ['Say what it should be, in a sentence']);
    if (sentence.length > ASKING_LIMITS.answer) throw new GatewayError(400, [`A change is at most ${ASKING_LIMITS.answer} characters`]);
    // The sentence is the person's answer about that part, kept before the model is asked.
    await this.addTurns(conversation, [{ speaker: 'person', text: `About ${assumption.label}: ${sentence}` }]);
    const before = this.latestProposal(conversation);
    await this.nextTurn(principal, conversation, view.object, view.method, skill, { change: { part, label: assumption.label, sentence } });
    // Settled once the skill has revised the proposal from it, and stays settled through later revisions.
    if (this.latestProposal(conversation) !== before) await this.recordConversation(conversation, [[`${NS.p}changedPart`, literal(part)]]);
    return this.conversationView(conversation);
  }

  /** Checks and keeps what a person gave: a text, or a PDF within its bounds (spec 3.3, Starting from what the person has). */
  private async keepGiven(given: { text?: string; file?: { name: string; data: string } }, reads = Boolean(this.options.askingModel?.readsDocuments)): Promise<{ location: string; view: GivenView }> {
    if (Boolean(given.text !== undefined) === Boolean(given.file)) throw new GatewayError(400, ['Give a text or a PDF, one of the two']);
    if (given.text !== undefined) {
      const text = given.text.trim();
      if (!text) throw new GatewayError(400, ['Write what you have first']);
      if (text.length > GIVEN_LIMITS.characters) throw new GatewayError(400, [`What you write is at most ${GIVEN_LIMITS.characters.toLocaleString('en-US')} characters; this is ${text.length.toLocaleString('en-US')}`]);
      return { location: this.exports.keep(await sha256(text), 'written.txt', text), view: { kind: 'text', characters: text.length } };
    }
    const file = given.file!;
    if (!reads) throw new GatewayError(400, ['The connected model does not read documents: write it out instead']);
    if (typeof file.name !== 'string' || !/\.pdf$/i.test(file.name.trim())) throw new GatewayError(400, [`Upload a PDF: ${String(file.name ?? 'that file').trim()} is not one`]);
    const data = typeof file.data === 'string' ? file.data.replace(/\s+/g, '') : '';
    if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new GatewayError(400, ['The file did not arrive whole: upload it again']);
    const bytes = pdfBytes(data);
    if (bytes.length > GIVEN_LIMITS.bytes) throw new GatewayError(400, [`A PDF is at most ${GIVEN_LIMITS.bytes / 1024 / 1024} MB`]);
    if (!bytes.startsWith('%PDF-')) throw new GatewayError(400, [`${file.name} is not a PDF`]);
    const pages = pdfPages(bytes);
    if (pages !== undefined && pages > GIVEN_LIMITS.pages) throw new GatewayError(400, [`A PDF is at most ${GIVEN_LIMITS.pages} pages; ${file.name} has ${pages}`]);
    const name = file.name.trim();
    // Kept as given, base64, and never read here: the model reads it.
    return { location: this.exports.keep(await sha256(data), `${name}.base64`, data), view: { kind: 'document', name, ...(pages ? { pages } : {}) } };
  }

  /** What the person gave to draft from, as the conversation records it, read back from where it is kept. */
  private givenOf(conversation: string): { view: GivenView; location: string; text?: string; request: () => NonNullable<AskingRequest['given']> } | undefined {
    const r = this.q(`SELECT ?kind ?location ?name ?pages ?characters WHERE { GRAPH <${conversation}> { <${conversation}> p:givenKind ?kind ; p:draftedFrom ?location
        OPTIONAL { <${conversation}> p:givenName ?name } OPTIONAL { <${conversation}> p:givenPages ?pages } OPTIONAL { <${conversation}> p:givenCharacters ?characters } } }`)[0];
    if (!r) return undefined;
    const read = () => {
      const content = this.exports.read(r.location);
      if (content === undefined) throw new GatewayError(404, ['What you gave is no longer kept here: start again from it']);
      return content;
    };
    if (r.kind === 'text') {
      const text = read();
      return { view: { kind: 'text', characters: Number(r.characters ?? text.length) }, location: r.location, text, request: () => ({ text }) };
    }
    const pages = r.pages ? Number(r.pages) : undefined;
    return { view: { kind: 'document', name: r.name, ...(pages ? { pages } : {}) }, location: r.location, request: () => ({ document: { name: r.name, data: read(), pages: pages ?? 0 } }) };
  }

  private isSettling(conversation: string): boolean {
    return ask(this.graph.store, `ASK { GRAPH <${conversation}> { <${conversation}> p:settling true } }`);
  }

  /** The latest proposal a conversation gave. */
  private latestProposal(conversation: string): string | undefined {
    return this.q(`SELECT ?p WHERE { GRAPH ?p { ?p a p:Proposal ; p:fromConversation <${conversation}> ; prov:generatedAtTime ?at } } ORDER BY DESC(?at) DESC(STRLEN(STR(?p))) DESC(?p) LIMIT 1`)[0]?.p;
  }

  /** Adds facts about a conversation to its graph, and removes others, through the queue and the journal. */
  private recordConversation(conversation: string, add: [string, Term][], remove: [string, Term][] = []): Promise<void> {
    return this.enqueue(async () => {
      const c = namedNode(conversation);
      const removed = remove.map(([p, o]) => quad(c, namedNode(p), o, c)).filter((q) => this.graph.store.has(q));
      const added = add.map(([p, o]) => quad(c, namedNode(p), o, c));
      this.options.journal?.append('conversation', this.now(), removed, added);
      for (const q of removed) this.graph.store.delete(q);
      for (const q of added) this.graph.store.add(q);
    });
  }

  /** True when the skill's input takes a description or joins, whose parts cite and assume (spec 3.3, Asking). */
  private describes(skill: SkillRow, name: string): boolean {
    const datatype = skill.inputs.find((i) => i.name === name)?.datatype;
    return [`${NS.p}WorldDescription`, `${NS.p}DomainDescription`, `${NS.p}Joins`].includes(datatype ?? '');
  }

  /**
   * A draft's values grounded in what the person gave (spec 3.3, Each part cites where it came from): sources not found
   * are dropped, and the assumptions listed by part, the model's own and every part that cites nothing, leaving out what
   * the person has accepted or just changed.
   */
  private groundDraft(skill: SkillRow, values: MadeProposal['values'], given: NonNullable<ReturnType<Gateway['givenOf']>>, turns: AskingTurn[], conversation: string, stated: { part: string; assumed: string }[], changed?: string) {
    const said = [...(given.text ? [citedWords(given.text)] : []), ...turns.filter((t) => t.speaker === 'person').map((t) => citedWords(t.text))];
    const kept = (source: string) => {
      const page = citedPage(source);
      if (given.view.kind === 'document' && page !== undefined) return page >= 1 && (given.view.pages === undefined || page <= given.view.pages);
      const words = citedWords(source);
      return Boolean(words) && said.some((x) => x.includes(words));
    };
    // A changed part leaves the list; an accepted one stays on it, shown accepted, through later revisions.
    const settled = new Set([...this.changedParts(conversation), ...(changed ? [changed] : [])]);
    const assumptions: Omit<ProposalAssumption, 'accepted'>[] = [];
    const grounded = values.map((v) => {
      if (!this.describes(skill, v.name)) return v;
      let value: unknown;
      try {
        value = JSON.parse(v.value);
      } catch {
        return v;
      }
      value = keepSources(value, kept);
      const parts = partsOf(value);
      const listed = new Map<string, string>();
      for (const a of stated) {
        const m = /^(world|type|relationship|method|role|person|example|same|rename|widening)\b\s*(.*)$/i.exec(a.part);
        const part = (m ? findPart(parts, { kind: m[1].toLowerCase(), name: m[2] || m[1] }) : undefined) ?? findPart(parts, { name: a.part }) ?? parts.find((p) => p.kind === 'world');
        if (part && !settled.has(part.key)) listed.set(part.key, listed.has(part.key) ? `${listed.get(part.key)} ${a.assumed}` : a.assumed);
      }
      for (const part of parts) if (!part.cited && !settled.has(part.key) && !listed.has(part.key)) listed.set(part.key, 'Nothing you gave says this.');
      // In the order the parts are read.
      for (const part of parts) if (listed.has(part.key)) assumptions.push({ part: part.key, label: part.label, assumed: listed.get(part.key)! });
      const text = JSON.stringify(value);
      return { ...v, value: text, valueLabel: text };
    });
    return { values: grounded, assumptions };
  }

  /** The asking skill the principal may use for a method on an object, once every check of running it passes. */
  private async askingCheck(principal: Principal, idOrIri: string, method: string): Promise<{ object: string; skill: SkillRow }> {
    this.authorize(principal);
    if (this.isAgent(principal)) throw new GatewayError(403, ['Only a person talks a method through. Agents may not.']);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!this.canRead(principal, type)) throw new GatewayError(403, ['Your role cannot read this object']);
    if (!ask(this.graph.store, `ASK { <${method}> a p:Method ; p:appliesTo <${type}> }`)) throw new GatewayError(400, ['This method does not apply to this object']);
    if (!this.capacities(principal, method, object).length) throw new GatewayError(403, ['Your role cannot run this method']);
    const blocks = this.askingBlocks(method);
    if (blocks.length) throw new GatewayError(400, blocks);
    const preconditions = this.q(`SELECT ?pre WHERE { <${method}> p:precondition ?pre }`).map((r) => r.pre);
    const problems = await conformanceProblems(this.graph, object, preconditions);
    if (problems.length) throw new GatewayError(400, problems);
    const today = this.now().toISOString().slice(0, 10);
    const row = this.q(`SELECT ?skill ?label ?version ?instructions WHERE {
        ?skill a p:Skill ; p:serves <${method}> ; p:asks true ; rdfs:label ?label ; p:skillVersion ?version ; p:approvedOn ?approved ; p:instructions ?instructions .
        FILTER(STR(?approved) <= "${today}")
        FILTER(NOT EXISTS { ?skill p:usableBy ?r } || EXISTS { ${this.rolesValues(principal, '?held')} ?skill p:usableBy ?held }) } ORDER BY ?label LIMIT 1`)[0];
    if (!row) throw new GatewayError(400, ['No approved skill you may use talks this method through']);
    return { object, skill: { skill: row.skill, label: row.label, version: row.version, instructions: row.instructions, recommends: false, inputs: this.proposedInputs(row.skill, method) } };
  }

  /** The principal's open conversation on an object and method, if there is one. */
  private openConversation(principal: Principal, object: string, method: string): string | undefined {
    return this.q(`SELECT ?c WHERE { GRAPH ?c { ?c a p:Conversation ; p:conversationOf <${object}> ; p:method <${method}> ;
        prov:wasAssociatedWith <${principal.person}> ; p:conversationStatus p:ConversationStatus-open } }`)[0]?.c;
  }

  private startConversation(principal: Principal, object: string, method: string, skill: SkillRow): Promise<string> {
    return this.enqueue(async () => {
      // Another request may have started it while this one waited.
      const already = this.openConversation(principal, object, method);
      if (already) return already;
      const conversation = `${this.dataNamespace}conversation/${this.conversationCount + 1}`;
      const at = this.now();
      const g = namedNode(conversation);
      const add = (p: string, o: Term) => quad(g, namedNode(p), o, g);
      const quads = [
        add(RDF_TYPE, namedNode(`${NS.p}Conversation`)),
        add(`${NS.p}conversationOf`, namedNode(object)),
        add(`${NS.p}method`, namedNode(method)),
        add(`${NS.p}askedBy`, namedNode(skill.skill)),
        add(`${NS.p}skillVersion`, literal(skill.version)),
        add(`${NS.prov}wasAssociatedWith`, namedNode(principal.person)),
        ...this.actedAs(principal, method, object).map((holding) => add(`${NS.p}actedAs`, namedNode(holding))),
        ...(principal.account ? [add(`${NS.p}signedInAs`, literal(principal.account))] : []),
        add(`${NS.prov}generatedAtTime`, xsdDateTime(at)),
        add(`${NS.p}conversationStatus`, namedNode(`${NS.p}ConversationStatus-open`)),
      ];
      this.options.journal?.append('conversation', at, [], quads);
      for (const q of quads) this.graph.store.add(q);
      this.conversationCount++;
      return conversation;
    });
  }

  /** Adds turns to a conversation, in order, through the queue like every write. */
  private addTurns(conversation: string, turns: { speaker: 'skill' | 'person'; text: string; why?: string }[]): Promise<void> {
    return this.enqueue(async () => {
      const at = this.now();
      const g = namedNode(conversation);
      let n = this.turnsOf(conversation).length;
      const quads: oxigraph.Quad[] = [];
      for (const t of turns) {
        n++;
        const turn = `${conversation}/turn/${n}`;
        const add = (s: string, p: string, o: Term) => quads.push(quad(namedNode(s), namedNode(p), o, g));
        add(conversation, `${NS.p}turn`, namedNode(turn));
        add(turn, RDF_TYPE, namedNode(`${NS.p}Turn`));
        add(turn, `${NS.p}order`, literal(String(n), namedNode(`${NS.xsd}integer`)));
        add(turn, `${NS.p}speaker`, namedNode(`${NS.p}Speaker-${t.speaker}`));
        add(turn, `${NS.p}text`, literal(t.text));
        if (t.why) add(turn, `${NS.p}why`, literal(t.why));
        add(turn, `${NS.prov}generatedAtTime`, xsdDateTime(at));
      }
      this.options.journal?.append('conversation', at, [], quads);
      for (const q of quads) this.graph.store.add(q);
    });
  }

  private turnsOf(conversation: string): ConversationView['turns'] {
    return this.q(`SELECT ?order ?speaker ?text ?why ?at WHERE { GRAPH <${conversation}> { <${conversation}> p:turn ?t . ?t p:order ?order ; p:speaker ?speaker ; p:text ?text ;
        prov:generatedAtTime ?at OPTIONAL { ?t p:why ?why } } } ORDER BY ?order`).map((r) => ({
      speaker: r.speaker === `${NS.p}Speaker-person` ? 'person' : 'skill',
      text: r.text,
      ...(r.why ? { why: r.why } : {}),
      at: r.at,
    }));
  }

  /**
   * Asks the model what comes next and records it: a question, or a proposal checked as its inputs would check it. A
   * proposal that does not pass goes back to the model with the reasons, at most three times; then the reasons are the
   * skill's message and the conversation goes on (spec 3.3, Asking).
   */
  private async nextTurn(
    principal: Principal,
    conversation: string,
    object: string,
    method: string,
    skill: SkillRow,
    mode: { mustPropose?: boolean; change?: { part: string; label: string; sentence: string } } = {},
  ): Promise<void> {
    const model = this.options.askingModel!;
    // A draft from what the person gave, and its assumptions as they stand (spec 3.3, Starting from what the person has).
    const given = this.givenOf(conversation);
    const settling = this.isSettling(conversation);
    const latest = settling || mode.change ? this.latestProposal(conversation) : undefined;
    const standing = latest ? this.proposalViewOf(latest) : undefined;
    const described = standing?.values.find((v) => this.describes(skill, v.name)) ?? standing?.values[0];
    const current = standing && described ? { value: described.value, assumptions: (standing.assumptions ?? []).filter((a) => !a.accepted).map(({ part, label, assumed }) => ({ part, label, assumed })) } : undefined;
    const methodLabel = this.q(`SELECT ?l ?c WHERE { <${method}> rdfs:label ?l OPTIONAL { <${method}> rdfs:comment ?c } }`)[0];
    // The object's record, then those the skill declares it reads, as the person may read them (spec 3.3, Asking).
    // A version's world description is not among its details (spec 3.4, Preview, in detail), but a guide reads it.
    const records = [object, ...this.skillReads(principal, skill.skill, object)].map((o) => {
      const description = this.q(`SELECT ?d WHERE { <${o}> p:worldDescription ?d } LIMIT 1`)[0]?.d;
      return JSON.stringify({ ...this.recordFor(this.read(principal, o)), ...(description ? { worldDescription: JSON.parse(description) } : {}) }, null, 2);
    });
    const inputs: AskingInputSpec[] = skill.inputs.map((i) => ({ name: i.name, label: i.label, kind: askingKind(i.datatype) }));
    const turns: AskingTurn[] = this.turnsOf(conversation).map((t) => ({ speaker: t.speaker, text: t.text, ...(t.why ? { why: t.why } : {}) }));
    const mustPropose = turns.length >= ASKING_LIMITS.turns || Boolean(mode.mustPropose || mode.change);
    const extra = {
      ...(given ? { given: given.request() } : {}),
      ...(current ? { current } : {}),
      ...(mode.change ? { change: mode.change } : {}),
      ...(settling ? { settling: true } : {}),
    };
    let problems: string[] | undefined;
    for (let attempt = 0; attempt <= ASKING_LIMITS.retries; attempt++) {
      let reply;
      try {
        reply = await model.next({ instructions: skill.instructions, method: `${methodLabel.l}${methodLabel.c ? `: ${methodLabel.c}` : ''}`, inputs, records, turns, ...(problems ? { problems } : {}), mustPropose, ...extra });
      } catch (error) {
        console.warn(`The asking model could not carry on ${skill.label}.`, error instanceof Error ? error.message : error);
        throw new GatewayError(502, [withCause('The model could not carry on the conversation. What you said is kept; try again.', error)]);
      }
      if (isQuestion(reply)) {
        if (mustPropose) {
          problems = [mode.change ? 'Revise the proposal from the person\'s sentence now: do not ask' : mode.mustPropose ? 'Propose now from what the person gave, and list what you assume' : `The conversation has reached ${ASKING_LIMITS.turns} turns, so propose now from what you have`];
          continue;
        }
        const question = reply.question.trim();
        if (!question) throw new GatewayError(502, ['The model asked nothing. What you said is kept; try again.']);
        await this.addTurns(conversation, [{ speaker: 'skill', text: question, ...(reply.why.trim() ? { why: reply.why.trim() } : {}) }]);
        return;
      }
      const checked = await this.checkProposed(skill, reply.values, turns, object, given?.text);
      if (checked.problems.length) {
        problems = checked.problems;
        continue;
      }
      const draft = given ? this.groundDraft(skill, checked.values, given, turns, conversation, reply.assumptions ?? [], mode.change?.part) : undefined;
      const made: MadeProposal = {
        values: draft?.values ?? checked.values,
        reasoning: reply.reasoning.trim(),
        restsOn: [{ iri: object, identifier: this.summary(object).identifier }],
        ranBy: { model: reply.model },
        ...(draft?.assumptions.length ? { assumptions: draft.assumptions } : {}),
        ...(given ? { draftedFrom: given.location } : {}),
      };
      const said = !given
        ? 'I have enough to propose. Review it below.'
        : mode.change
          ? `I have changed ${mode.change.label} as you said. Review it below.`
          : turns.some((t) => t.speaker === 'person')
            ? 'I have revised the proposal. Review it below.'
            : `I have drafted it from ${given.view.kind === 'text' ? 'what you wrote' : given.view.name}. Review it below${draft?.assumptions.length ? ', the assumptions first' : ''}.`;
      await this.addTurns(conversation, [{ speaker: 'skill', text: said }]);
      if (settling) await this.recordConversation(conversation, [], [[`${NS.p}settling`, literal('true', namedNode(`${NS.xsd}boolean`))]]);
      await this.recordProposal(principal, skill, method, [object], made, conversation);
      return;
    }
    await this.addTurns(conversation, [{ speaker: 'skill', text: `I could not put a proposal together yet: ${problems!.join('; ')}. Tell me more and I will try again.` }]);
  }

  /** The objects an asking skill also reads (p:reads) that the principal may read: along a relationship, in a state if given. */
  private skillReads(principal: Principal, skill: string, object: string): string[] {
    const found = this.q(`SELECT DISTINCT ?o WHERE { <${skill}> p:reads ?r .
        { ?r p:along ?rel . <${object}> ?rel ?o } UNION { ?r p:alongInverse ?rel . ?o ?rel <${object}> }
        OPTIONAL { ?r p:inState ?state } FILTER(!BOUND(?state) || EXISTS { ?o ?dim ?state . ?dim a p:StateDimension }) ?o p:identifier ?id } ORDER BY ?id`).map((r) => r.o);
    return found.filter((o) => this.canRead(principal, this.typeOf(o).type));
  }

  /** Each proposed value checked as its input would check it; every input the skill proposes must be given. */
  private async checkProposed(
    skill: SkillRow,
    given: { name: string; value: string; quotes?: string[] }[],
    turns: AskingTurn[],
    object: string,
    text?: string,
  ): Promise<{ values: MadeProposal['values']; problems: string[] }> {
    // Only words the person said or wrote, word for word, are kept as a value's quotes: a part never cites what they did not say.
    const said = [...(text ? [text] : []), ...turns.filter((t) => t.speaker === 'person').map((t) => t.text)].map((t) => t.replace(/\s+/g, ' '));
    const grounded = (quotes: string[] = []) => [...new Set(quotes.map((q) => q.replace(/\s+/g, ' ').trim()).filter((q) => q && said.some((s) => s.includes(q))))];
    const problems: string[] = [];
    const values: MadeProposal['values'] = [];
    for (const i of skill.inputs) {
      const v = given.find((x) => x.name === i.name)?.value?.trim();
      if (!v) {
        problems.push(`${i.label} is missing`);
        continue;
      }
      if (i.datatype === `${NS.p}WorldDescription` || i.datatype === `${NS.p}DomainDescription`) problems.push(...(await this.worldDescriptionProblems(i.label, v, i.datatype)));
      else if (i.datatype === `${NS.p}Joins`) problems.push(...(await this.joinedFromInput(object, i.input, i.label, v)).problems);
      else if ([`${NS.xsd}decimal`, `${NS.xsd}integer`].includes(i.datatype ?? '') && !/^-?\d+(\.\d+)?$/.test(v)) problems.push(`${i.label} must be a number`);
      else if (i.datatype === `${NS.xsd}date` && !/^\d{4}-\d{2}-\d{2}$/.test(v)) problems.push(`${i.label} must be a date, such as 2026-03-01`);
      const quotes = grounded(given.find((x) => x.name === i.name)?.quotes);
      values.push({ name: i.name, label: i.label, value: v, valueLabel: v, restsOn: [], ...(quotes.length ? { quotes } : {}) });
    }
    for (const x of given) if (!skill.inputs.some((i) => i.name === x.name)) problems.push(`${x.name} is not an input this skill proposes`);
    return { values, problems };
  }

  /**
   * Why a world description does not pass: not JSON, or not a world once compiled and checked (spec 3.1). A domain
   * description must also name no areas.
   */
  private async worldDescriptionProblems(label: string, text: string, datatype = `${NS.p}WorldDescription`): Promise<string[]> {
    let description: unknown;
    try {
      description = JSON.parse(text);
    } catch {
      return [`${label} is not a world description in its fixed form`];
    }
    if (datatype === `${NS.p}DomainDescription` && typeof description === 'object' && description !== null && ('domains' in description || 'uses' in description))
      return [`${label} describes one area of work, so it names no areas: describe each area as its own domain model, and join them in a world model`];
    if (!this.options.checkWorld) return [`${label} cannot be checked here: this deployment has no way to check a world description`];
    return this.options.checkWorld(description);
  }

  /** The descriptions a joined world uses: those held by the objects the object links to along a relationship, by identifier. */
  private usedDescriptions(object: string, along: string, graph?: Graph): unknown[] {
    return this.q(`SELECT ?d ?id WHERE { <${object}> <${along}> ?v . ?v p:worldDescription ?d ; p:identifier ?id } ORDER BY ?id`, graph).map((r) => JSON.parse(r.d));
  }

  /**
   * Joins completed into a joined world description (spec 3.1, Input): the world and joins given, and the descriptions the
   * object links to along the input's relationship, as they are; checked as a joined world.
   */
  private async joinedFromInput(object: string, input: string, label: string, raw: string): Promise<{ text?: string; problems: string[] }> {
    const along = this.q(`SELECT ?a WHERE { <${input}> p:usesAlong ?a }`)[0]?.a;
    if (!along) return { problems: [`${label} names no objects whose descriptions it joins`] };
    let given: { world?: unknown; joins?: unknown };
    try {
      given = JSON.parse(raw);
    } catch {
      return { problems: [`${label} are not joins in their fixed form: give the world and its joins`] };
    }
    if (typeof given !== 'object' || given === null || Array.isArray(given) || !given.world) return { problems: [`${label} are not joins in their fixed form: give the world and its joins`] };
    return this.checkJoined({ world: given.world, uses: this.usedDescriptions(object, along), ...(given.joins !== undefined ? { joins: given.joins } : {}) });
  }

  private async checkJoined(joined: { world: unknown; uses: unknown[]; joins?: unknown }): Promise<{ text?: string; problems: string[] }> {
    if (!joined.uses.length) return { problems: ['There are no domain descriptions to join'] };
    if (!this.options.checkWorld) return { problems: ['Joins cannot be checked here: this deployment has no way to check a world description'] };
    const problems = await this.options.checkWorld(joined);
    return problems.length ? { problems } : { text: JSON.stringify(joined), problems: [] };
  }

  private conversationFor(principal: Principal, id: string): string {
    this.authorize(principal);
    const conversation = id.includes('://') ? id : `${this.dataNamespace}conversation/${id}`;
    const owner = this.q(`SELECT ?p WHERE { GRAPH <${conversation}> { <${conversation}> a p:Conversation ; prov:wasAssociatedWith ?p } }`)[0]?.p;
    // Someone else's conversation is answered as if it did not exist.
    if (!owner || owner !== principal.person) throw new GatewayError(404, [`No conversation ${id}`]);
    return conversation;
  }

  private conversationView(conversation: string): ConversationView {
    const r = this.q(`SELECT ?object ?method ?methodLabel ?skill ?skillLabel ?status WHERE { GRAPH <${conversation}> { <${conversation}> p:conversationOf ?object ; p:method ?method ;
        p:askedBy ?skill ; p:conversationStatus ?status } ?method rdfs:label ?methodLabel . ?skill rdfs:label ?skillLabel }`)[0];
    const turns = this.turnsOf(conversation);
    const proposal = this.latestProposal(conversation);
    const given = this.givenOf(conversation);
    return {
      conversation,
      skill: r.skill,
      skillLabel: r.skillLabel,
      method: r.method,
      methodLabel: r.methodLabel,
      object: r.object,
      objectIdentifier: this.summary(r.object).identifier,
      status: r.status.slice(`${NS.p}ConversationStatus-`.length) as ConversationView['status'],
      turns,
      questionsAnswered: turns.filter((t) => t.speaker === 'person').length,
      ...(proposal ? { proposal: this.proposalViewOf(proposal) } : {}),
      ...(given ? { given: given.view } : {}),
      ...(this.isSettling(conversation) ? { settling: true } : {}),
    };
  }

  /** A recorded proposal, read back as it was shown. */
  private proposalViewOf(proposal: string): ProposalView {
    const head = this.q(`SELECT ?skill ?label ?version ?method ?ranBy ?reasoning ?at ?fellBack ?from WHERE { GRAPH <${proposal}> { <${proposal}> p:proposedBy ?skill ; p:skillVersion ?version ;
        p:method ?method ; p:ranBy ?ranBy ; p:reasoning ?reasoning ; prov:generatedAtTime ?at OPTIONAL { <${proposal}> p:fellBack ?fellBack } OPTIONAL { <${proposal}> p:draftedFrom ?from } } ?skill rdfs:label ?label }`)[0];
    const assumptions = this.proposalAssumptions(proposal);
    const procedure = this.q(`SELECT ?l WHERE { ?pr rdfs:label ?l FILTER(STR(?l) = ${JSON.stringify(head.ranBy)}) . <${head.skill}> p:referenceProcedure ?pr }`)[0];
    const values = this.q(`SELECT ?v ?name ?label ?value WHERE { GRAPH <${proposal}> { <${proposal}> p:proposedValue ?v . ?v p:valueOf ?input ; p:proposedAs ?value } ?input p:inputName ?name ; rdfs:label ?label ; p:order ?order } ORDER BY ?order`);
    const quotes = (v: string) => this.q(`SELECT ?q WHERE { GRAPH <${proposal}> { <${v}> p:quotes ?q } }`).map((r) => r.q).sort();
    const restsOn = this.q(`SELECT ?o WHERE { GRAPH <${proposal}> { <${proposal}> p:restsOn ?o } }`).map((r) => ({ iri: r.o, identifier: this.summary(r.o).identifier }));
    return {
      proposal,
      skill: head.skill,
      label: head.label,
      version: head.version,
      method: head.method,
      ranBy: procedure ? { procedure: head.ranBy } : { model: head.ranBy },
      ...(head.fellBack ? { fellBack: head.fellBack } : {}),
      reasoning: head.reasoning,
      values: values.map((v) => {
        const q = quotes(v.v);
        return { name: v.name, label: v.label, value: v.value, valueLabel: v.value, restsOn: [], ...(q.length ? { quotes: q } : {}) };
      }),
      restsOn,
      generatedAt: head.at,
      ...(assumptions?.length ? { assumptions } : {}),
      ...(head.from ? { draftedFrom: head.from } : {}),
    };
  }

  /** A proposal's assumptions, in order, each accepted or not as the person settled it in its conversation. */
  private proposalAssumptions(proposal: string): ProposalAssumption[] | undefined {
    const rows = this.q(`SELECT ?part ?label ?assumed ?conversation WHERE { GRAPH <${proposal}> { <${proposal}> p:assumption ?a . ?a p:order ?order ; p:part ?part ; p:partLabel ?label ; p:assumed ?assumed
        OPTIONAL { <${proposal}> p:fromConversation ?conversation } } } ORDER BY ?order`);
    if (!rows.length) return undefined;
    const accepted = new Set(rows[0].conversation ? this.acceptedParts(rows[0].conversation) : []);
    return rows.map((r) => ({ part: r.part, label: r.label, assumed: r.assumed, accepted: accepted.has(r.part) }));
  }

  /** The parts whose assumptions the person accepted in a conversation. */
  private acceptedParts(conversation: string): string[] {
    return this.q(`SELECT ?part WHERE { GRAPH <${conversation}> { <${conversation}> p:acceptedPart ?part } }`).map((r) => r.part);
  }

  /** The parts whose assumptions the person changed, each revised by the skill. */
  private changedParts(conversation: string): string[] {
    return this.q(`SELECT ?part WHERE { GRAPH <${conversation}> { <${conversation}> p:changedPart ?part } }`).map((r) => r.part);
  }

  // ---------------------------------------------------------------- generated drafts (spec 3.4)

  /**
   * Drafts (spec 3.4, Generated drafts): the connected model writes the method's draft from what the principal may read
   * of the object and its declared links. The draft is recorded before it is returned, and changes nothing.
   */
  async draft(principal: Principal, idOrIri: string, method: string): Promise<DraftView> {
    this.authorize(principal);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!this.canRead(principal, type)) throw new GatewayError(403, ['Your role cannot read this object']);
    if (!ask(this.graph.store, `ASK { <${method}> a p:Method ; p:appliesTo <${type}> }`)) throw new GatewayError(400, ['This method does not apply to this object']);
    if (!this.capacities(principal, method, object).length) throw new GatewayError(403, ['Your role cannot run this method']);
    if (!ask(this.graph.store, `ASK { <${method}> p:producesDraft true }`)) throw new GatewayError(400, ['This method does not produce a draft']);
    const blocks = this.draftBlocks(method, true);
    if (blocks.length) throw new GatewayError(400, blocks);
    const preconditions = this.q(`SELECT ?pre WHERE { <${method}> p:precondition ?pre }`).map((r) => r.pre);
    const problems = await conformanceProblems(this.graph, object, preconditions);
    if (problems.length) throw new GatewayError(400, problems);

    // The records, read as the principal: hidden properties stay hidden, and personal-data reads are audited as theirs.
    const drafting = this.draftingOf(method)!;
    const objects = [object];
    for (const rel of drafting.drawsOn) {
      for (const { o } of this.q(`SELECT DISTINCT ?o WHERE { <${object}> <${rel}> ?o } ORDER BY ?o`)) {
        const linkedType = this.q(`SELECT ?t WHERE { <${o}> a ?t . ?t a p:ObjectType }`)[0]?.t;
        if (linkedType && this.canRead(principal, linkedType) && !objects.includes(o)) objects.push(o);
      }
    }
    const records = JSON.stringify(objects.map((o) => this.recordFor(this.read(principal, o))), null, 2);
    let reply;
    try {
      reply = await this.options.drafter!.draft({ instructions: drafting.instructions, records });
    } catch (error) {
      console.warn('The drafting model could not draft.', error instanceof Error ? error.message : error);
      if (error instanceof DraftingError) throw new GatewayError(502, error.reasons);
      throw error;
    }
    const text = reply.text.trim();
    if (!text) throw new GatewayError(502, ['The model returned no text. Nothing was recorded.']);
    const [instructionsDigest, recordsDigest] = await Promise.all([sha256(drafting.instructions), sha256(records)]);

    // Recorded before it is shown, through the queue like every write.
    return this.enqueue(async () => {
      const draft = `${this.dataNamespace}draft/${this.draftCount + 1}`;
      const at = this.now();
      const g = namedNode(draft);
      const add = (p: string, o: Term) => quad(g, namedNode(p), o, g);
      const quads = [
        add(RDF_TYPE, namedNode(`${NS.p}Draft`)),
        add(`${NS.p}method`, namedNode(method)),
        add(`${NS.p}draftOf`, namedNode(object)),
        add(`${NS.prov}wasAssociatedWith`, namedNode(principal.person)),
        ...this.actedAs(principal, method, object).map((holding) => add(`${NS.p}actedAs`, namedNode(holding))),
        ...(principal.account ? [add(`${NS.p}signedInAs`, literal(principal.account))] : []),
        add(`${NS.p}modelId`, literal(reply.model)),
        add(`${NS.p}instructionsDigest`, literal(instructionsDigest)),
        add(`${NS.p}recordsDigest`, literal(recordsDigest)),
        ...objects.map((o) => add(`${NS.p}given`, namedNode(o))),
        add(`${NS.prov}generatedAtTime`, xsdDateTime(at)),
        add(`${NS.p}text`, literal(text)),
        add(`${NS.p}draftStatus`, namedNode(`${NS.p}DraftStatus-undecided`)),
      ];
      this.options.journal?.append('draft', at, [], quads);
      for (const q of quads) this.graph.store.add(q);
      this.draftCount++;
      return this.draftView(draft);
    });
  }

  /** An object's record as the model is given it: identifiers and labels, no addresses. */
  private recordFor(view: ObjectView) {
    return {
      identifier: view.identifier,
      type: view.typeLabel,
      state: view.state,
      properties: view.properties,
      ...(view.byOutsideAgents ? { writtenByOutsideAgent: view.byOutsideAgents } : {}),
      links: view.links.map((l) => ({ relationship: l.label, direction: l.direction === 'out' ? 'to' : 'from', objects: l.objects.map((o) => o.identifier) })),
    };
  }

  private draftView(draft: string): DraftView {
    const r = this.q(`SELECT ?method ?methodLabel ?object ?text ?model ?at ?status ?person ?name WHERE {
        GRAPH <${draft}> { <${draft}> a p:Draft ; p:method ?method ; p:draftOf ?object ; p:text ?text ; p:modelId ?model ; prov:generatedAtTime ?at ;
          p:draftStatus ?status ; prov:wasAssociatedWith ?person }
        ?method rdfs:label ?methodLabel . OPTIONAL { ?person rdfs:label ?name } }`)[0];
    if (!r) throw new GatewayError(404, [`No draft ${draft}`]);
    const identifier = (o: string) => this.q(`SELECT ?id WHERE { <${o}> p:identifier ?id }`)[0]?.id ?? o;
    const given = this.q(`SELECT ?o WHERE { GRAPH <${draft}> { <${draft}> p:given ?o } }`).map((g) => ({ iri: g.o, identifier: identifier(g.o) }));
    return {
      draft,
      method: r.method,
      methodLabel: r.methodLabel,
      object: r.object,
      objectIdentifier: identifier(r.object),
      text: r.text,
      model: r.model,
      generatedAt: r.at,
      status: r.status.slice(`${NS.p}DraftStatus-`.length) as DraftStatus,
      given: given.sort((a, b) => (a.iri === r.object ? -1 : b.iri === r.object ? 1 : a.identifier.localeCompare(b.identifier))),
      requestedBy: r.person,
      requestedByName: r.name ?? r.person,
    };
  }

  /** Only a person decides on a draft, once, for the object and method it was written for (spec 3.4). */
  private checkDraft(principal: Principal, object: string, method: string, given: DraftGiven) {
    this.authorize(principal);
    if (this.isAgent(principal)) throw new GatewayError(403, ['Only a person accepts or discards a draft. Agents may only ask for one.']);
    const view = this.draftView(given.draft);
    if (view.object !== object || view.method !== method) throw new GatewayError(400, ['This draft was written for another object or method']);
    if (view.status !== 'undecided') throw new GatewayError(400, [`This draft was already ${view.status}`]);
    const text = given.text.trim();
    if (!text) throw new GatewayError(400, ['The text is empty. Discard the draft instead.']);
    return { draft: given.draft, model: view.model, text, edited: text !== view.text };
  }

  /** The statements that decide a draft: its status, who decided and when. */
  private decideDraft(draft: string, principal: Principal, status: 'accepted' | 'discarded', at: Date) {
    const g = namedNode(draft);
    return {
      removed: [quad(g, namedNode(`${NS.p}draftStatus`), namedNode(`${NS.p}DraftStatus-undecided`), g)],
      added: [
        quad(g, namedNode(`${NS.p}draftStatus`), namedNode(`${NS.p}DraftStatus-${status}`), g),
        quad(g, namedNode(`${NS.p}decidedBy`), namedNode(principal.person), g),
        quad(g, namedNode(`${NS.p}decidedAt`), xsdDateTime(at), g),
      ],
    };
  }

  /** Reads a draft back, such as when a person returns to a process they set aside. Only for roles that may run its method. */
  getDraft(principal: Principal, draft: string): DraftView {
    this.authorize(principal);
    const view = this.draftView(draft.includes('://') ? draft : `${this.dataNamespace}draft/${draft}`);
    if (!this.canRead(principal, this.typeOf(view.object).type)) throw new GatewayError(403, ['Your role cannot read this object']);
    if (!this.capacities(principal, view.method, view.object).length) throw new GatewayError(403, ['Your role cannot run this method']);
    return view;
  }

  /** Discards a draft: recorded, and nothing else changes. */
  discardDraft(principal: Principal, draft: string): Promise<DraftView> {
    return this.enqueue(async () => {
      const iri = draft.includes('://') ? draft : `${this.dataNamespace}draft/${draft}`;
      const view = this.draftView(iri);
      if (!this.capacities(principal, view.method, view.object).length) throw new GatewayError(403, ['Your role cannot run this method']);
      this.checkDraft(principal, view.object, view.method, { draft: iri, text: view.text });
      const at = this.now();
      const { removed, added } = this.decideDraft(iri, principal, 'discarded', at);
      this.options.journal?.append('draft', at, removed, added);
      for (const q of removed) this.graph.store.delete(q);
      for (const q of added) this.graph.store.add(q);
      return this.draftView(iri);
    });
  }

  /** What signing a method on an object means, and who would sign: undefined when the method needs no signature. */
  private signatureRequest(principal: Principal, method: string, object: string): SignatureRequest | undefined {
    const signerName = this.q(`SELECT ?n WHERE { <${principal.person}> rdfs:label ?n }`)[0]?.n ?? principal.person;
    const signed = (meaning: string, practice?: PracticeInForce) => ({
      signer: principal.person, signerName, meaning, statement: statementOf(this.graph.store, practice?.version, meaning),
      ...(practice ? { practice } : {}), development: Boolean(this.options.developmentSignatures),
    });
    const after = (list: { roleLabel: string; meaning: string }[]) => (list.length ? { signsAfter: list.map(({ roleLabel, meaning }) => ({ roleLabel, meaning })) } : {});
    // A later signer's meaning is their own, from the practice version the request started under (spec 3.3, The notary practice).
    if (this.givesSignature(method)) {
      const r = signingRequest(this.graph.store, object);
      if (!r.waiting) throw new GatewayError(400, ['The signing request has already ended']);
      const given = signaturesOn(this.graph.store, object);
      const [own, ...rest] = furtherSigners(this.graph.store, r.version).slice(given.length - 1);
      return {
        ...signed(own.meaning, practiceVersion(this.graph.store, r.version, false)),
        signedAlready: given.map(({ signerName: name, signedAt, meaning }) => ({ signerName: name, signedAt, meaning })),
        ...after(rest),
      };
    }
    const meaning = this.q(`SELECT ?m WHERE { <${method}> p:requiresSignature true ; p:signatureMeaning ?m }`)[0]?.m;
    if (!meaning) return undefined;
    const practice = this.practiceOf(method);
    if (practice && 'refused' in practice) throw new GatewayError(403, [practice.refused]);
    return { ...signed(meaning, practice), ...after(practice ? furtherSigners(this.graph.store, practice.version) : []) };
  }

  /** The practice a signed method runs under today, or why it cannot (spec 3.3, Practices). */
  private practiceOf(method: string) {
    return practiceFor(this.graph.store, method, this.now().toISOString().slice(0, 10));
  }

  /** Electronic signatures (spec 3.4): the principal signs, never an agent, and only as development mode allows. */
  private checkSignature(principal: Principal, method: string, given: SignatureGiven | undefined, object: string): SignatureRequest | undefined {
    const request = this.signatureRequest(principal, method, object);
    if (!request) return undefined;
    if (this.isAgent(principal)) throw new GatewayError(403, ['Only a person can sign. Agents never sign.']);
    if (!this.options.developmentSignatures) throw new GatewayError(403, ['Signing needs an identity provider, and none is connected yet.']);
    if (!given) throw new GatewayError(400, ['This method needs your signature.']);
    const normal = (n: string) => n.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    if (normal(given.typedName) !== normal(request.signerName)) throw new GatewayError(400, ['The typed name does not match your name.']);
    return request;
  }

  private describe_(effects: string[]): string[] {
    return effects.map((e) => this.q(`SELECT ?d WHERE { <${e}> p:description ?d }`)[0]?.d ?? e);
  }

  /** A variant's difference, named for the variant it belongs to, such as "Variant-2 removes" (spec 3.3, Variants). */
  private differenceOwner(node: string, graph: Graph): string | undefined {
    const r = this.q(`SELECT ?id ?side WHERE { ?v ?side <${node}> ; p:identifier ?id . VALUES ?side { p:adds p:removes } } LIMIT 1`, graph)[0];
    return r ? `${r.id} ${r.side.slice(NS.p.length)}` : undefined;
  }

  /** Labels a change from the graph it was made in: identifiers for objects, labels for concepts and people. */
  private changeView(c: Change, graph: Graph): ChangeView {
    const label = (term?: Term) => {
      if (!term) return undefined;
      // A world description reads by its world's name: it was reviewed part by part, never as its form (spec 3.1).
      if (term.termType === 'Literal' && c.property === `${NS.p}worldDescription`) return worldDescriptionLabel(term.value);
      if (term.termType === 'Literal' && c.property === `${NS.p}briefingDraft`) return 'the overview, as drafted';
      if (term.termType === 'Literal' && c.property === `${NS.p}logo`) return logoLabel(term.value);
      if (term.termType === 'Literal') return term.value;
      // A coded value or a term by its label, a person by name, an object by its identifier.
      const r = this.q(`SELECT ?pref ?id ?l WHERE { OPTIONAL { <${term.value}> skos:prefLabel ?pref } OPTIONAL { <${term.value}> p:identifier ?id } OPTIONAL { <${term.value}> rdfs:label ?l } } LIMIT 1`, graph)[0];
      return r?.pref ?? r?.l ?? r?.id ?? term.value;
    };
    return {
      subject: c.subject,
      property: c.property,
      oldValue: c.oldValue?.value,
      newValue: c.newValue?.value,
      subjectLabel: this.differenceOwner(c.subject, graph) ?? label(namedNode(c.subject))!,
      propertyLabel: c.property === RDF_TYPE ? 'type' : label(namedNode(c.property))!,
      ...(c.oldValue ? { oldLabel: label(c.oldValue) } : {}),
      ...(c.newValue ? { newLabel: label(c.newValue) } : {}),
    };
  }

  /** Compose a method (spec 3.4): its inputs with their kinds, choices and defaults, and its archetype. */
  /** True when a method's steps are pinned to the rules: by the method, a domain of the type it applies to, or the world (spec 5.4, Pinned). */
  private pinnedToRules(method: string): boolean {
    return ask(
      this.graph.store,
      `ASK { { <${method}> p:stepsPinnedToRules true } UNION { <${method}> p:appliesTo/p:inDomain ?d . ?d p:stepsPinnedToRules true }
        UNION { ?o a owl:Ontology ; p:namespace ?n ; p:stepsPinnedToRules true } }`,
    );
  }

  /**
   * Choose steps (spec 3.4; 5.4, Who chooses): a run's steps for this object and person, each with why. A pick only one object
   * or person qualifies for is taken. A pinned method, or one with no model connected, takes the rules'; otherwise the model
   * places the inputs the ontology does not mark, and every placement is checked: one outside an input's allowed classes,
   * or without a reason, is the rule's. When the model fails, the rules decide, and the result says why.
   */
  async chooseSteps(principal: Principal, idOrIri: string, method: string): Promise<StepChoice> {
    const composition = await this.compose(principal, idOrIri, method);
    const slots = ruleSlots(this.graph.store, method);
    const labels = new Map(problemClasses(this.graph.store).map((c) => [c.problemClass, c.label]));
    const byLabel = new Map([...labels].map(([iri, label]) => [label.toLowerCase(), iri]));

    // One option is no choice: a pick that only one qualifies for follows from the data, and is taken.
    const taken: StepChoice['taken'] = [];
    for (const slot of slots) {
      const input = composition.inputs.find((i) => i.name === slot.input);
      if (slot.fixed || !slot.picks || input?.many || input?.choices?.length !== 1) continue;
      const [only] = input.choices;
      taken.push({ input: input.name, value: only.value, label: only.label });
      Object.assign(slot, { slot: 'check', problemClass: CLASS.follows, why: `Only ${only.label} qualifies, so it is taken.`, fixed: true, allowed: [CLASS.follows] });
    }
    const byRules = (chosenBy: StepChoice['chosenBy'], reason?: string): StepChoice => ({ steps: assemble(this.graph.store, slots), chosenBy, taken, ...(reason ? { reason } : {}) });
    if (this.pinnedToRules(method)) return byRules('pinned');
    const model = this.options.stepModel;
    const placeable = slots.filter((s) => !s.fixed && s.input);
    if (!model || !placeable.length) return byRules('rules');

    const comment = (iri: string) => this.q(`SELECT ?c WHERE { <${iri}> rdfs:comment ?c }`)[0]?.c;
    const inputIri = (name: string) => this.q(`SELECT ?i WHERE { <${method}> p:input ?i . ?i p:inputName ${JSON.stringify(name)} }`)[0]?.i;
    try {
      const chosen = await model.place({
        method: { label: composition.label, ...(comment(method) ? { description: comment(method) } : {}) },
        object: { type: composition.object.typeLabel, identifier: composition.object.identifier, title: composition.object.title, state: composition.object.state },
        roles: [this.rolesLabel(principal)],
        fixed: slots.filter((s) => s.fixed).map((s) => ({ label: labels.get(s.problemClass) ?? s.problemClass, why: s.why, ...(s.input ? { input: s.input } : {}) })),
        placeable: placeable.map((s) => {
          const input = composition.inputs.find((i) => i.name === s.input);
          const description = inputIri(s.input!) && comment(inputIri(s.input!)!);
          return {
            input: s.input!,
            label: input?.label ?? s.input!,
            ...(description ? { description } : {}),
            byRule: labels.get(s.problemClass) ?? s.problemClass,
            why: s.why,
            allowed: s.allowed.map((a) => labels.get(a) ?? a),
            ...(input?.choices ? { choices: { count: input.choices.length, some: input.choices.slice(0, 5).map((c) => c.label) } } : {}),
          };
        }),
        classes: [...labels].map(([iri, label]) => ({ label, needs: comment(iri) ?? '' })),
      });
      // Every placement is checked against the input's allowed classes; anything else stays the rule's.
      const placements = new Map<string, Placement>();
      for (const p of chosen.placements) if (!placements.has(p.input)) placements.set(p.input, p);
      for (const slot of placeable) {
        const p = placements.get(slot.input!);
        const problemClass = p && byLabel.get(p.problemClass.toLowerCase());
        if (!p || !problemClass || !slot.allowed.includes(problemClass) || !p.why.trim()) continue;
        Object.assign(slot, { problemClass, slot: slotOf(problemClass), why: p.why.trim().slice(0, 300) });
      }
      return { steps: assemble(this.graph.store, slots), chosenBy: 'model', model: chosen.model, taken };
    } catch (error) {
      console.warn('The step model could not place the steps; the rules decide instead.', error instanceof Error ? error.message : error);
      return byRules('rules', withCause('The model could not choose the steps, so the rules did.', error));
    }
  }

  async compose(principal: Principal, idOrIri: string, method: string): Promise<MethodComposition> {
    this.authorize(principal);
    if (this.isAgent(principal) && ask(this.graph.store, `ASK { <${method}> p:requiresSignature true }`)) throw new GatewayError(403, ['Only a person can sign. Agents never sign.']);
    const object = this.resolveFor(principal, idOrIri);
    const { type } = this.typeOf(object);
    if (!this.canRead(principal, type)) throw new GatewayError(403, ['Your role cannot read this object']);
    const m = this.q(`SELECT ?label WHERE { <${method}> a p:Method ; p:appliesTo <${type}> ; rdfs:label ?label }`)[0];
    if (!m) throw new GatewayError(400, ['This method does not apply to this object']);
    if (!this.capacities(principal, method, object).length) throw new GatewayError(403, ['Your role cannot run this method']);
    if (ask(this.graph.store, `ASK { <${method}> p:onSet true }`)) throw new GatewayError(400, ['This method acts on a set of objects chosen together']);

    const validator = validatorFor(this.graph);
    const signature = this.signatureRequest(principal, method, object);
    const inputs = await Promise.all(this.inputs(method).map(async (input): Promise<ComposedInput> => {
      const base = {
        name: input.name,
        label: input.label,
        ...(input.perObject === 'true' ? { perObject: true } : {}),
        // The floor (spec 5.4): a judgment or a reason is the person's, never pre-filled from a proposal.
        ...(input.judgment === 'true' ? { judgment: true } : {}),
        ...(input.reason === 'true' ? { reason: true } : {}),
      };
      if (input.datatype === `${NS.xsd}anyURI`) return { ...base, kind: 'url' };
      if (input.datatype === `${NS.xsd}decimal` || input.datatype === `${NS.xsd}integer`) return { ...base, kind: 'number' };
      if (input.datatype === `${NS.p}WorldDescription` || input.datatype === `${NS.p}DomainDescription`) return { ...base, kind: 'text', worldDescription: true };
      if (input.datatype === `${NS.p}Joins`) return { ...base, kind: 'text', joins: true };
      if (input.datatype) return { ...base, kind: 'text' };
      if (input.takesFile === 'true') return { ...base, kind: 'file' };
      if (input.permissionsForMatch === 'true') {
        // Permissions over every type, starting from reaching each one that holds no personal data (spec 3.3, Both directions),
        // or from nothing, such as what one outside grant means.
        const choices = matchChoices(this.graph.store);
        const start = input.startEmpty === 'true' ? new Set<string>() : permissionTokens(startingPermissions(this.graph.store));
        return { ...base, kind: 'choice', many: true, permissions: true, choices, default: choices.map((c) => c.value).filter((v) => start.has(v)).join(' ') };
      }
      if (input.permissionsAlong) {
        // Permissions, checked for what is granted now, grouped by object type (spec 3.3, Changing what a holding grants).
        const held = this.permissionsHeld(object, input.permissionsAlong);
        const choices = permissionChoices(this.graph.store, held);
        const offered = new Set(choices.map((c) => c.value));
        const current = [...permissionTokens(holding(this.graph.store, held).permissions)].filter((t) => offered.has(t));
        return { ...base, kind: 'choice', many: true, permissions: true, choices, default: choices.map((c) => c.value).filter((v) => current.includes(v)).join(' ') };
      }
      if (input.valuesFrom) {
        // The input's shape may narrow the scheme, such as causality without "unassessed".
        const narrowed = this.q(`SELECT ?value WHERE { <${input.input}> p:inputShape ?shape . ?shape sh:in/rdf:rest*/rdf:first ?value }`).map((r) => r.value);
        const choices = this.q(`SELECT ?value ?label WHERE { ?value skos:inScheme <${input.valuesFrom}> ; skos:prefLabel ?label ; p:order ?order FILTER NOT EXISTS { ?value p:valueStatus p:ValueStatus-deprecated } } ORDER BY ?order`)
          .filter((c) => !narrowed.length || narrowed.includes(c.value));
        return { ...base, kind: 'choice', choices: asChoices(choices), ...(input.manyValues === 'true' ? { many: true } : {}), ...(input.defaultValue ? { default: input.defaultValue } : {}) };
      }
      if (input.isActor && signature) {
        // A signed method's person input is the signer: the principal, and nobody else (spec 3.4).
        return { ...base, kind: 'person', choices: [{ value: principal.person, label: signature.signerName }], default: principal.person };
      }
      if (input.isActor) {
        // People who may run this method on this object with some role or variant they hold, within its scope (spec 3.3,
        // Many hats), or everyone when no one may yet. The principal by default.
        let people = this.q(`SELECT DISTINCT ?value ?label WHERE { ?value a p:Person ; rdfs:label ?label } ORDER BY ?label`)
          .filter((p) => this.capacities({ person: p.value }, method, object).length);
        if (!people.length) people = this.q(`SELECT ?value ?label WHERE { ?value a p:Person ; rdfs:label ?label } ORDER BY ?label`);
        const self = people.some((p) => p.value === principal.person) ? principal.person : undefined;
        return { ...base, kind: 'person', choices: asChoices(people), ...(self ? { default: self } : {}) };
      }
      const candidates = (input.choicesAlong
        ? this.q(`SELECT ?value ?label WHERE { <${object}> ${this.pathSparql(input.choicesAlong)} ?value . ?value p:identifier ?label ${this.scopeFilter(principal, '?value')} } ORDER BY ?label`)
        : this.q(`SELECT ?value ?label WHERE { ?value a <${input.objectOf}> ; p:identifier ?label FILTER(?value != <${object}>) ${this.scopeFilter(principal, '?value')} } ORDER BY ?label`)
      ).map((c) => {
        // An object reads as its identifier, with its title where it says more, such as a value's label.
        const title = titleOf(this.graph.store, c.value);
        return title && title.toLowerCase() !== c.label.toLowerCase() ? { ...c, label: `${c.label} · ${title}` } : c;
      });
      // A link's input never offers an object the method's object links to already (spec 3.1, Effect).
      const linked = new Set(this.q(`SELECT ?v WHERE { <${method}> p:effect ?e . ?e a p:Link ; p:toInput <${input.input}> ; p:linkedBy ?rel . <${object}> ?rel ?v }`).map((r) => r.v));
      candidates.splice(0, candidates.length, ...candidates.filter((c) => !linked.has(c.value)));
      // Only objects that meet the input's shape qualify, such as cases that are not closed.
      const shapes = this.q(`SELECT ?shape WHERE { <${input.input}> p:inputShape ?shape }`).map((r) => r.shape);
      const qualifying = [];
      for (const c of candidates) if (!(await conformanceProblems(this.graph, c.value, shapes, validator)).length) qualifying.push(c);
      return { ...base, kind: 'object', choices: asChoices(qualifying) };
    }));
    return { method, label: m.label, archetype: archetypeOf(this.graph.store, method), steps: stepsOf(this.graph.store, method), object: this.summary(object), inputs, ...(signature ? { signature } : {}), ...this.skillsOffered(principal, method) };
  }

  private async checkInputs(principal: Principal, object: string, method: string, given: Record<string, string>): Promise<Map<string, Term>> {
    const inputs = this.inputs(method);
    const signed = ask(this.graph.store, `ASK { <${method}> p:requiresSignature true }`);
    const problems: string[] = [];
    const resolved = new Map<string, Term>();
    for (const name of Object.keys(given)) {
      if (!inputs.some((i) => i.name === name)) problems.push(`Unknown input ${name}`);
    }
    for (const input of inputs) {
      // An input with a default value takes it when none is given.
      const raw = given[input.name] ?? input.defaultValue;
      if (raw === undefined || (raw === '' && !input.permissionsAlong)) {
        problems.push(`${input.label} is required`);
        continue;
      }
      let value: Term;
      if (input.datatype === `${NS.p}WorldDescription` || input.datatype === `${NS.p}DomainDescription`) {
        problems.push(...(await this.worldDescriptionProblems(input.label, raw, input.datatype)));
        resolved.set(input.input, literal(raw, namedNode(`${NS.p}WorldDescription`)));
        continue;
      }
      if (input.datatype === `${NS.p}Joins`) {
        // Joins are completed with the descriptions the object links to, and the value is the joined world description.
        const joined = await this.joinedFromInput(object, input.input, input.label, raw);
        problems.push(...joined.problems);
        if (joined.text) resolved.set(input.input, literal(joined.text, namedNode(`${NS.p}WorldDescription`)));
        continue;
      }
      if (input.datatype) {
        if (input.datatype === `${NS.xsd}anyURI` && !URL.canParse(raw)) problems.push(`${input.label} must be a web address`);
        const numeric = [`${NS.xsd}decimal`, `${NS.xsd}integer`].includes(input.datatype);
        if (numeric && !/^-?\d+(\.\d+)?$/.test(raw.trim())) problems.push(`${input.label} must be a number`);
        else if (input.datatype === `${NS.xsd}integer` && !/^-?\d+$/.test(raw.trim())) problems.push(`${input.label} must be a whole number`);
        // A look's brand color or logo, checked wherever given (spec 3.1, Looks).
        const look = input.datatype === `${NS.p}BrandColor` ? lookValueProblems(input.label, 'color', raw.trim()) : input.datatype === `${NS.p}SvgImage` ? lookValueProblems(input.label, 'svg', raw) : undefined;
        if (look) problems.push(...look.problems);
        value = literal(look ? look.value : numeric ? raw.trim() : raw, namedNode(input.datatype));
      } else if (input.takesFile === 'true') {
        // One file, given as JSON with its name and text (spec 3.3, Both directions). The commit records its name and
        // checksum, never its text; the text waits to be kept until the commit.
        let file: { name?: unknown; text?: unknown } = {};
        try {
          file = JSON.parse(raw);
        } catch {
          problems.push(`${input.label}: give a file`);
          continue;
        }
        if (typeof file.name !== 'string' || !file.name.trim() || typeof file.text !== 'string' || !file.text.length) {
          problems.push(`${input.label}: give a file`);
          continue;
        }
        const checksum = await sha256(file.text);
        this.givenFiles.set(checksum, { name: file.name.trim(), text: file.text });
        resolved.set(input.input, literal(JSON.stringify({ name: file.name.trim(), sha256: checksum })));
        continue;
      } else if (input.permissionsForMatch === 'true') {
        // Permissions, each one a match offers, consistent as a role's grants must be (spec 3.3, Both directions).
        const offered = new Set(matchChoices(this.graph.store).map((c) => c.value));
        const chosen = [...new Set(raw.split(/\s+/).filter(Boolean))];
        for (const value of chosen) if (!offered.has(value)) problems.push(`${input.label}: ${value.split(/[#/@]/).pop()} is not offered`);
        if (!problems.length) problems.push(...permissionErrors(this.graph.store, 'What was entered', permissionsFrom(chosen)));
        resolved.set(input.input, literal(chosen.join(' ')));
        continue;
      } else if (input.permissionsAlong) {
        // Permissions, each one the change offers (spec 3.3, Changing what a holding grants). Unchecking all is allowed.
        const offered = new Set(permissionChoices(this.graph.store, this.permissionsHeld(object, input.permissionsAlong)).map((c) => c.value));
        const chosen = [...new Set(raw.split(/\s+/).filter(Boolean))];
        for (const value of chosen) if (!offered.has(value)) problems.push(`${input.label}: ${value.split(/[#/@]/).pop()} is not offered`);
        resolved.set(input.input, literal(chosen.join(' ')));
        continue;
      } else if (input.manyValues === 'true') {
        // Many values from a scheme, sent separated by spaces (spec 3.1, Input), each allowed by the scheme and the input's shape.
        const chosen = [...new Set(raw.split(/\s+/).filter(Boolean))];
        const narrowed = this.q(`SELECT ?value WHERE { <${input.input}> p:inputShape ?shape . ?shape sh:in/rdf:rest*/rdf:first ?value }`).map((r) => r.value);
        for (const iri of chosen) {
          if (!ask(this.graph.store, `ASK { <${iri}> skos:inScheme <${input.valuesFrom}> }`) || (narrowed.length && !narrowed.includes(iri))) problems.push(`${input.label}: ${iri.split(/[#/]/).pop()} is not an allowed value`);
        }
        resolved.set(input.input, literal(chosen.join(' ')));
        continue;
      } else {
        const iri = input.valuesFrom ? raw : this.tryResolve(raw);
        value = namedNode(iri);
        if (input.valuesFrom && !ask(this.graph.store, `ASK { <${iri}> skos:inScheme <${input.valuesFrom}> }`)) problems.push(`${input.label} is not an allowed value`);
        if (input.objectOf && !ask(this.graph.store, `ASK { <${iri}> a <${input.objectOf}> }`)) problems.push(`${input.label} is not the right kind of object`);
        if (input.isActor && !ask(this.graph.store, `ASK { <${iri}> a p:Person }`)) problems.push(`${input.label} is not a known person`);
        else if (input.isActor && signed && iri !== principal.person) problems.push(`${input.label} must be you: nobody signs for someone else`);
        if (input.choicesAlong && !ask(this.graph.store, `ASK { <${object}> ${this.pathSparql(input.choicesAlong)} <${iri}> }`)) problems.push(`${input.label} is not one of the allowed choices`);
        if (input.objectOf && !this.visible(principal, iri)) problems.push(`${input.label}: no object ${raw}`);
      }
      for (const { shape } of this.q(`SELECT ?shape WHERE { <${input.input}> p:inputShape ?shape }`)) {
        problems.push(...(await conformanceProblems(this.graph, value.value, [shape])));
      }
      for (const { prop } of this.q(`SELECT ?prop WHERE { <${input.input}> p:distinctFrom ?prop }`)) {
        if (ask(this.graph.store, `ASK { <${object}> <${prop}> <${value.value}> }`)) problems.push(`${input.label} must be someone else (rule 5: separation of duties)`);
      }
      resolved.set(input.input, value);
    }
    if (problems.length) throw new GatewayError(400, problems);
    return resolved;
  }

  private tryResolve(raw: string): string {
    try {
      return this.resolve(raw);
    } catch {
      return raw.includes('://') ? raw : `${this.dataNamespace}${raw}`;
    }
  }

  private set(work: Graph, subject: string, property: string, value: Term | undefined, changes: Change[], replace = true) {
    const s = namedNode(subject);
    const p = namedNode(property);
    const old = replace ? (work.store.match(s, p, null, defaultGraph()) as oxigraph.Quad[]) : [];
    for (const q of old) {
      work.store.delete(q);
      changes.push({ subject, property, oldValue: q.object as Term });
    }
    if (value) {
      work.store.add(quad(s, p, value, defaultGraph()));
      const last = changes.at(-1);
      if (old.length && last && last.subject === subject && last.property === property && !last.newValue) last.newValue = value;
      else changes.push({ subject, property, newValue: value });
    }
  }

  private applyStateChange(work: Graph, object: string, effect: string, inputs: Map<string, Term>, changes: Change[], created: string[] = [], principal?: Principal) {
    const e = this.q(`SELECT ?dim ?value ?fromInput ?along ?alongInverse ?whenInput ?whenValue WHERE { <${effect}> p:dimension ?dim .
        OPTIONAL { <${effect}> p:value ?value } OPTIONAL { <${effect}> p:valueFromInput ?fromInput } OPTIONAL { <${effect}> p:along ?along }
        OPTIONAL { <${effect}> p:alongInverse ?alongInverse } OPTIONAL { <${effect}> p:whenInput ?whenInput ; p:whenValue ?whenValue } }`)[0];
    if (e.whenInput && inputs.get(e.whenInput)?.value !== e.whenValue) return;
    // It may leave out what the same commit creates, such as the version it makes current (spec 3.1, Effect).
    const except = ask(this.graph.store, `ASK { <${effect}> p:exceptCreated true }`) ? new Set(created) : new Set<string>();
    const value = e.value ? namedNode(e.value) : inputs.get(e.fromInput);
    const targets = e.along
      ? this.q(`SELECT ?t WHERE { <${object}> <${e.along}> ?t }`, work).map((r) => r.t)
      : e.alongInverse
        ? this.q(`SELECT ?t WHERE { ?t <${e.alongInverse}> <${object}> }`, work).map((r) => r.t)
        : [object];
    // It may record who ran the method on what it moved, so a later method can be kept from them (spec 3.1, Effect; p:notBy).
    const actorAs = principal && this.q(`SELECT ?p WHERE { <${effect}> p:recordsActorAs ?p }`)[0]?.p;
    for (const target of targets) {
      if (except.has(target)) continue;
      this.set(work, target, e.dim, value, changes);
      if (actorAs) this.set(work, target, actorAs, namedNode(principal.person), changes);
    }
  }

  private applyCreation(work: Graph, object: string, effect: string, inputs: Map<string, Term>, principal: Principal, at: Date, changes: Change[]): string {
    const e = this.q(`SELECT ?type ?typeLabel ?link ?actorAs ?setsDate ?fromDate ?days WHERE { <${effect}> p:createsType ?type . ?type rdfs:label ?typeLabel .
        OPTIONAL { <${effect}> p:linkedBy ?link } OPTIONAL { <${effect}> p:recordsActorAs ?actorAs } OPTIONAL { <${effect}> p:setsDate ?setsDate }
        OPTIONAL { <${effect}> p:fromDate ?fromDate } OPTIONAL { <${effect}> p:plusDays/p:parameterValue ?days } }`)[0];
    const created = this.mint(work, e.type, changes);
    if (e.link) this.set(work, created, e.link, namedNode(object), changes, false);
    // A second link, to what the method's object links to, such as a decision on the scenario's parent.
    for (const { by, to } of this.q(`SELECT ?by ?to WHERE { <${effect}> p:alsoLinkedBy ?by ; p:alsoLinkedTo ?to }`)) {
      for (const { v } of this.q(`SELECT ?v WHERE { <${object}> <${to}> ?v }`, work)) this.set(work, created, by, namedNode(v), changes, false);
    }
    const states = [
      ...this.q(`SELECT ?v WHERE { <${effect}> p:initialState ?v }`).map((r) => r.v),
      ...this.q(`SELECT ?i WHERE { <${effect}> p:initialFromInput ?i }`).map((r) => inputs.get(r.i)!.value),
    ];
    for (const value of states) {
      const dim = this.q(`SELECT ?d WHERE { ?d p:dimensionOf <${e.type}> ; p:valuesFrom ?s . <${value}> skos:inScheme ?s }`)[0].d;
      this.set(work, created, dim, namedNode(value), changes, false);
    }
    if (e.actorAs) this.set(work, created, e.actorAs, namedNode(principal.person), changes, false);
    // The look of the object the method ran on, as it is now, such as a kept design system version (spec 3.1, Looks).
    if (ask(this.graph.store, `ASK { <${effect}> p:copiesLook true }`)) {
      for (const property of LOOK_PROPERTIES) {
        for (const q of work.store.match(namedNode(object), namedNode(property), null, defaultGraph()) as oxigraph.Quad[]) this.set(work, created, property, q.object as Term, changes, false);
      }
    }
    // Values the new object takes from the method's inputs, such as the description a new version holds.
    for (const { property, input } of this.q(`SELECT ?property ?input WHERE { <${effect}> p:setsFromInput [ p:setsProperty ?property ; p:fromInput ?input ] }`)) {
      const value = inputs.get(input);
      if (value) this.set(work, created, property, value, changes, false);
    }
    if (e.setsDate) {
      let day = at;
      if (e.fromDate) {
        const from = this.q(`SELECT ?d WHERE { <${object}> <${e.fromDate}> ?d }`, work)[0]?.d;
        if (!from) throw new GatewayError(400, [`The object has no ${e.fromDate.split('#').pop()} to count from`]);
        day = new Date(`${from}T00:00:00Z`);
        day.setUTCDate(day.getUTCDate() + Number(e.days ?? 0));
      }
      this.set(work, created, e.setsDate, literal(day.toISOString().slice(0, 10), namedNode(`${NS.xsd}date`)), changes, false);
    }
    return created;
  }

  /** A new object of a type: its identifier, from the type's prefix (or else its name) and the next free number, and its type. */
  private mint(work: Graph, type: string, changes: Change[]): string {
    const named = this.q(`SELECT ?l ?prefix WHERE { <${type}> rdfs:label ?l OPTIONAL { <${type}> p:identifierPrefix ?prefix } }`)[0];
    const prefix = named.prefix ?? named.l.replace(/[^A-Za-z]+/g, '');
    let n = Number(this.q(`SELECT (COUNT(?o) AS ?n) WHERE { ?o a <${type}> }`, work)[0].n) + 1;
    while (ask(work.store, `ASK { ?o p:identifier "${prefix}-${n}" }`)) n++;
    const identifier = `${prefix}-${n}`;
    const created = `${this.dataNamespace}${identifier}`;
    this.set(work, created, RDF_TYPE, namedNode(type), changes, false);
    this.set(work, created, `${NS.p}identifier`, literal(identifier), changes, false);
    return created;
  }

  private applyLink(work: Graph, object: string, effect: string, inputs: Map<string, Term>, changes: Change[]) {
    const e = this.q(`SELECT ?link ?input ?same WHERE { <${effect}> p:linkedBy ?link ; p:toInput ?input OPTIONAL { <${effect}> p:replacingSameAlong ?same } }`)[0];
    const value = inputs.get(e.input);
    // It replaces the links to objects that share the new one's value along a relationship, such as an older version.
    if (e.same && value) {
      for (const { old } of this.q(`SELECT ?old WHERE { <${object}> <${e.link}> ?old . ?old <${e.same}> ?v . <${value.value}> <${e.same}> ?v FILTER(?old != <${value.value}>) }`, work)) {
        const q = quad(namedNode(object), namedNode(e.link), namedNode(old), defaultGraph());
        work.store.delete(q);
        changes.push({ subject: object, property: e.link, oldValue: namedNode(old) });
      }
    }
    this.set(work, object, e.link, value, changes, false);
  }

  /** An unlink (spec 3.1, Effect): removes the object's links along a relationship. */
  private applyUnlink(work: Graph, object: string, effect: string, changes: Change[]) {
    const link = this.q(`SELECT ?link WHERE { <${effect}> p:linkedBy ?link }`)[0].link;
    this.set(work, object, link, undefined, changes);
  }

  /**
   * A recombination (spec 3.1, Effect): a new version from the joins of the version the object holds now and the
   * descriptions it links to now. When they do not combine, nothing is created and the reasons are returned.
   */
  private async applyRecombination(work: Graph, object: string, effect: string, inputs: Map<string, Term>, principal: Principal, at: Date, changes: Change[]): Promise<{ created?: string; refusals?: string[] }> {
    const e = this.q(`SELECT ?from ?state ?along WHERE { <${effect}> p:joinsFrom ?from ; p:usesAlong ?along OPTIONAL { <${effect}> p:inState ?state } }`)[0];
    const current = this.q(`SELECT ?d WHERE { ?v <${e.from}> <${object}> ; p:worldDescription ?d ${e.state ? `. ?v ?dim <${e.state}>` : ''} }`, work)[0]?.d;
    if (!current) return { refusals: ['There are no joins yet to combine again: shape the joins first'] };
    const held = JSON.parse(current) as { world: unknown; joins?: unknown };
    const joined = await this.checkJoined({ world: held.world, uses: this.usedDescriptions(object, e.along, work), ...(held.joins !== undefined ? { joins: held.joins } : {}) });
    if (!joined.text) return { refusals: joined.problems };
    const created = this.applyCreation(work, object, effect, inputs, principal, at, changes);
    this.set(work, created, `${NS.p}worldDescription`, literal(joined.text, namedNode(`${NS.p}WorldDescription`)), changes, false);
    return { created };
  }

  /** The commit's provenance record, as statements in its own named graph. */
  private record(id: string, principal: Principal, object: string, method: string, inputs: Map<string, Term>, changes: Change[], created: string[], pending: string[], at: Date, signature?: SignatureRequest, onBehalfOf?: string, actedAs?: string[], graph?: Graph): oxigraph.Quad[] {
    const g = namedNode(id);
    const quads: oxigraph.Quad[] = [];
    const add = (s: string, p: string, o: Term) => quads.push(quad(namedNode(s), namedNode(p), o, g));
    add(id, RDF_TYPE, namedNode(`${NS.p}Commit`));
    add(id, `${NS.p}method`, namedNode(method));
    add(id, `${NS.p}target`, namedNode(object));
    add(id, `${NS.prov}wasAssociatedWith`, namedNode(principal.person));
    for (const holding of actedAs ?? this.actedAs(principal, method, object, graph)) add(id, `${NS.p}actedAs`, namedNode(holding));
    if (principal.account) add(id, `${NS.p}signedInAs`, literal(principal.account));
    if (onBehalfOf) add(id, `${NS.p}onBehalfOf`, namedNode(onBehalfOf));
    add(id, `${NS.prov}startedAtTime`, literal(at.toISOString(), namedNode(`${NS.xsd}dateTime`)));
    // An outside agent's commit records who answered for it, its organization, its version and its reason, as they are now.
    if (this.isAgent(principal)) {
      const a = this.q(`SELECT ?org ?person WHERE { <${principal.person}> p:operatedBy ?org ; p:accountablePerson ?person }`)[0];
      if (a) {
        add(id, `${NS.p}answeredForBy`, namedNode(a.person));
        add(id, `${NS.p}agentOrganization`, namedNode(a.org));
      }
      if (principal.reason) add(id, `${NS.p}agentReason`, literal(principal.reason.trim()));
      if (principal.client) add(id, `${NS.p}agentVersion`, literal(`${principal.client.name} ${principal.client.version}`));
    }
    let i = 0;
    for (const [input, value] of inputs) {
      const iv = `${id}/input/${++i}`;
      add(id, `${NS.p}inputValue`, namedNode(iv));
      add(iv, RDF_TYPE, namedNode(`${NS.p}InputValue`));
      add(iv, `${NS.p}forInput`, namedNode(input));
      add(iv, `${NS.rdf}value`, value);
    }
    changes.forEach((c, k) => {
      const ch = `${id}/change/${k + 1}`;
      add(id, `${NS.p}change`, namedNode(ch));
      add(ch, RDF_TYPE, namedNode(`${NS.p}ValueChange`));
      add(ch, `${NS.p}changedSubject`, namedNode(c.subject));
      add(ch, `${NS.p}changedProperty`, namedNode(c.property));
      if (c.oldValue) add(ch, `${NS.p}oldValue`, c.oldValue);
      if (c.newValue) add(ch, `${NS.p}newValue`, c.newValue);
    });
    for (const o of created) add(id, `${NS.prov}generated`, namedNode(o));
    for (const e of pending) add(id, `${NS.p}pendingEffect`, namedNode(e));
    if (signature) {
      // Bound to the commit's own record, so the signature cannot be separated from what was signed.
      const sig = `${id}/signature`;
      add(id, `${NS.p}signature`, namedNode(sig));
      add(sig, RDF_TYPE, namedNode(`${NS.p}Signature`));
      add(sig, `${NS.p}signedBy`, namedNode(signature.signer));
      add(sig, `${NS.p}signedAt`, literal(at.toISOString(), namedNode(`${NS.xsd}dateTime`)));
      add(sig, `${NS.p}meaning`, literal(signature.meaning));
      add(sig, `${NS.p}statement`, literal(signature.statement));
      if (signature.practice) add(id, `${NS.p}ranUnder`, namedNode(signature.practice.version));
      if (signature.development) add(sig, `${NS.p}isDevelopmentSignature`, literal('true', namedNode(`${NS.xsd}boolean`)));
    }
    return quads;
  }

  // ---------------------------------------------------------------- background runs (spec 3.4)

  /** The run's own record, in its own named graph: queued, started by this commit. */
  private runRecord(run: string, principal: Principal, object: string, method: string, commit: string, at: Date): oxigraph.Quad[] {
    const g = namedNode(run);
    const add = (p: string, o: Term) => quad(g, namedNode(p), o, g);
    return [
      add(RDF_TYPE, namedNode(`${NS.p}Run`)),
      add(`${NS.p}method`, namedNode(method)),
      add(`${NS.p}target`, namedNode(object)),
      add(`${NS.prov}wasAssociatedWith`, namedNode(principal.person)),
      ...this.actedAs(principal, method, object).map((holding) => add(`${NS.p}actedAs`, namedNode(holding))),
      ...(principal.account ? [add(`${NS.p}signedInAs`, literal(principal.account))] : []),
      add(`${NS.p}startCommit`, namedNode(commit)),
      add(`${NS.prov}startedAtTime`, xsdDateTime(at)),
      add(`${NS.p}runStatus`, RUN_STATUS('queued')),
    ];
  }

  private runStatus(run: string): RunStatus | undefined {
    const status = this.q(`SELECT ?s WHERE { GRAPH <${run}> { <${run}> p:runStatus ?s } }`)[0]?.s;
    return status?.slice(`${NS.p}RunStatus-`.length) as RunStatus | undefined;
  }

  /** Changes a run's status: journal first, then the live graph. */
  private setRunStatus(run: string, from: RunStatus, to: RunStatus, extra: oxigraph.Quad[] = [], removedExtra: oxigraph.Quad[] = [], kind: JournalKind = 'run', at = this.now()) {
    const g = namedNode(run);
    const removed = [quad(g, namedNode(`${NS.p}runStatus`), RUN_STATUS(from), g), ...removedExtra];
    const added = [quad(g, namedNode(`${NS.p}runStatus`), RUN_STATUS(to), g), ...extra];
    this.options.journal?.append(kind, at, removed, added);
    for (const q of removed) this.graph.store.delete(q);
    for (const q of added) this.graph.store.add(q);
  }

  /** The worker: does a run's analysis and ends the run with its result or the reason it failed. */
  private async work(run: string): Promise<void> {
    const r = this.q(`SELECT ?method ?target ?person WHERE { GRAPH <${run}> { <${run}> p:method ?method ; p:target ?target ; prov:wasAssociatedWith ?person } }`)[0];
    const status = this.runStatus(run);
    if (!r || (status !== 'queued' && status !== 'running')) return;
    if (status === 'queued') this.setRunStatus(run, 'queued', 'running');
    this.progress.set(run, 0);
    const starter: Principal = { person: r.person };
    try {
      const outcome = await this.analyse(run, starter, r.method, r.target);
      this.endRun(run, starter, r.method, r.target, 'succeeded', outcome.message, outcome);
    } catch (error) {
      if (!(error instanceof GatewayError)) console.error(error);
      const reason = error instanceof GatewayError ? error.reasons.join(' ') : 'The worker failed. Nothing was changed.';
      this.endRun(run, starter, r.method, r.target, 'failed', reason);
    } finally {
      this.progress.delete(run);
    }
  }

  /**
   * A disproportionality analysis (spec 3.4, Background runs): applied to a working copy, validated against every shape,
   * and returned for the run's end to commit. Throws with the reasons when it cannot run or its result breaks a shape.
   */
  private async analyse(run: string, starter: Principal, method: string, object: string) {
    const analysis = analysisOf(this.graph.store, method);
    if (!analysis) throw new GatewayError(400, backgroundBlocks(this.graph.store, method));
    if (analysis.kind === 'ModelRun') return this.runModel(run, object, analysis.model!);
    const plan = planDisproportionality(this.graph.store, analysis.effect, object);
    if (plan.cannotRun) throw new GatewayError(400, [plan.cannotRun]);

    const e = this.q(`SELECT ?outcomeAs ?aggregatesBy ?typeLabel ?plural ?countsPlural WHERE { <${analysis.effect}> p:recordsOutcomeAs ?outcomeAs ; p:aggregatesBy ?aggregatesBy ;
        p:createsType ?type ; p:counts ?counts . ?type rdfs:label ?typeLabel ; p:pluralLabel ?plural . ?counts p:pluralLabel ?countsPlural }`)[0];
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const at = this.now();
    const changes: Change[] = [];
    const created: string[] = [];
    const found: string[] = [];
    const again: string[] = [];
    const stats = (f: (typeof plan.findings)[number]) =>
      `PRR ${Number.isFinite(f.prr) ? f.prr.toFixed(1) : 'unbounded'}, chi-squared ${f.chiSquare.toFixed(1)}`;
    for (const [i, f] of plan.findings.entries()) {
      this.progress.set(run, i / plan.findings.length);
      await yieldToReaders();
      if (!f.meets) continue;
      if (f.existing) {
        again.push(`${f.outcomeLabel[0].toUpperCase()}${f.outcomeLabel.slice(1)} meets the thresholds and already has ${f.existing}.`);
        continue;
      }
      const iri = this.applyCreation(work, object, analysis.effect, new Map(), starter, at, changes);
      this.set(work, iri, e.outcomeAs, namedNode(f.outcome), changes, false);
      for (const x of f.objects) this.set(work, iri, e.aggregatesBy, namedNode(x), changes, false);
      created.push(iri);
      const identifier = this.q(`SELECT ?id WHERE { <${iri}> p:identifier ?id }`, work)[0].id;
      found.push(`${identifier} for ${f.outcomeLabel}, in ${f.a} ${e.countsPlural.toLowerCase()} (${stats(f)})`);
    }
    this.progress.set(run, 1);

    await this.voidSignings(work, changes);
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work);
    if (problems.length) throw new GatewayError(400, problems);

    const what = e.plural.toLowerCase();
    const message = [
      found.length ? `Found ${found.length} new ${found.length === 1 ? e.typeLabel.toLowerCase() : what}: ${found.join('; ')}.` : `No new ${what}.`,
      ...again,
    ].join(' ');
    return { message, changes, created, work, at };
  }

  /**
   * A model run (spec 3.4, Model runs): the connected model reads the object and what it links to, with the inputs of the
   * run's starting commit, and returns what to create and set. Applied to a working copy and validated against every shape;
   * throws with the reasons when the model cannot run or its result breaks a shape.
   */
  private async runModel(run: string, object: string, name: string) {
    const model = CONNECTED_MODELS.get(name);
    if (!model) throw new GatewayError(400, [`${name} is not connected.`]);
    const inputs = Object.fromEntries(this.q(`SELECT ?name ?value WHERE { GRAPH <${run}> { <${run}> p:startCommit ?commit } GRAPH ?commit { ?commit p:inputValue ?iv . ?iv p:forInput ?input ; rdf:value ?value } ?input p:inputName ?name }`)
      .map((r) => [r.name, r.value]));
    const at = this.now();
    this.progress.set(run, 0.1);
    await yieldToReaders();
    let result;
    try {
      result = model.run({ store: this.graph.store, target: object, inputs, at });
    } catch (error) {
      throw new GatewayError(400, [error instanceof Error ? error.message : String(error)]);
    }
    this.progress.set(run, 0.8);
    const work: Graph = { store: this.workingCopy(), dataset: this.graph.dataset };
    const changes: Change[] = [];
    const created: string[] = [];
    const byKey = new Map<string, string>();
    for (const c of result.creates) {
      const iri = this.mint(work, c.type, changes);
      byKey.set(c.key, iri);
      created.push(iri);
    }
    for (const c of result.creates) {
      for (const { property, value } of c.values) {
        const term = 'key' in value ? namedNode(byKey.get(value.key) ?? '') : value;
        if ('key' in value && !byKey.has(value.key)) throw new GatewayError(400, [`${name} linked to an object it did not create.`]);
        this.set(work, byKey.get(c.key)!, property, term, changes, false);
      }
    }
    for (const { subject, property, value } of result.sets) this.set(work, subject, property, value, changes);
    await this.voidSignings(work, changes);
    this.progress.set(run, 1);
    work.dataset = defaultGraphDataset(work.store);
    const problems = await validateData(work);
    if (problems.length) throw new GatewayError(400, problems);
    return { message: result.message, changes, created, work, at };
  }

  /** Ends a run: its result commit, if any, its status, and the starter's notification, in one journal entry. */
  private endRun(run: string, starter: Principal, method: string, object: string, status: 'succeeded' | 'failed', message: string,
    outcome?: { changes: Change[]; created: string[]; work: Graph; at: Date }) {
    const at = outcome?.at ?? this.now();
    const g = namedNode(run);
    const removed: oxigraph.Quad[] = [];
    const added: oxigraph.Quad[] = [
      quad(g, namedNode(`${NS.prov}endedAtTime`), xsdDateTime(at), g),
      quad(g, namedNode(`${NS.p}message`), literal(message), g),
    ];
    let commit: string | undefined;
    if (outcome?.changes.length) {
      commit = `${this.dataNamespace}commit/${this.commitCount + 1}`;
      // The worker commits on the starter's behalf, in the capacities the run was started in.
      const worker: Principal = { person: WORKER };
      const capacities = this.q(`SELECT ?h WHERE { GRAPH <${run}> { <${run}> p:actedAs ?h } }`).map((x) => x.h);
      removed.push(...outcome.changes.filter((c) => c.oldValue).map((c) => quad(namedNode(c.subject), namedNode(c.property), c.oldValue!, defaultGraph())));
      added.push(
        ...outcome.changes.filter((c) => c.newValue).map((c) => quad(namedNode(c.subject), namedNode(c.property), c.newValue!, defaultGraph())),
        ...this.record(commit, worker, object, method, new Map(), outcome.changes, outcome.created, [], at, undefined, starter.person, capacities),
        ...this.signingNotices(outcome.work, outcome.changes, at),
        quad(g, namedNode(`${NS.p}resultCommit`), namedNode(commit), g),
      );
    }
    // The starter is told how it ended (spec 3.4). Only they see it.
    const notification = `${this.dataNamespace}notification/${this.notificationCount + 1}`;
    const n = namedNode(notification);
    const methodLabel = this.q(`SELECT ?l WHERE { <${method}> rdfs:label ?l }`)[0].l;
    const add = (p: string, o: Term) => added.push(quad(n, namedNode(p), o, n));
    add(RDF_TYPE, namedNode(`${NS.p}Notification`));
    add(`${NS.p}recipient`, namedNode(starter.person));
    add(`${NS.p}about`, g);
    add(`${NS.p}target`, namedNode(object));
    add(`${NS.p}title`, literal(`${methodLabel} ${status === 'succeeded' ? 'finished' : 'failed'}`));
    add(`${NS.p}message`, literal(message));
    add(`${NS.prov}generatedAtTime`, xsdDateTime(at));

    this.setRunStatus(run, this.runStatus(run)!, status, added, removed, commit ? 'commit' : 'run', at);
    if (commit) {
      this.graph.dataset = outcome!.work.dataset;
      this.commitCount++;
    }
    this.notificationCount++;
  }

  private runView(run: string): RunView {
    const r = this.q(`SELECT ?method ?methodLabel ?target ?person ?name ?status ?startedAt ?endedAt ?message ?result WHERE {
        GRAPH <${run}> { <${run}> p:method ?method ; p:target ?target ; prov:wasAssociatedWith ?person ; p:runStatus ?status ; prov:startedAtTime ?startedAt .
          OPTIONAL { <${run}> prov:endedAtTime ?endedAt } OPTIONAL { <${run}> p:message ?message } OPTIONAL { <${run}> p:resultCommit ?result } }
        ?method rdfs:label ?methodLabel . OPTIONAL { ?person rdfs:label ?name } }`)[0];
    if (!r) throw new GatewayError(404, [`No run ${run}`]);
    const status = r.status.slice(`${NS.p}RunStatus-`.length) as RunStatus;
    const created = r.result
      ? this.q(`SELECT ?iri ?identifier WHERE { GRAPH <${r.result}> { <${r.result}> prov:generated ?iri } ?iri p:identifier ?identifier } ORDER BY ?identifier`).map((c) => ({ iri: c.iri, identifier: c.identifier }))
      : [];
    const progress = this.progress.get(run);
    return {
      run,
      method: r.method,
      methodLabel: r.methodLabel,
      object: r.target,
      objectIdentifier: this.q(`SELECT ?id WHERE { <${r.target}> p:identifier ?id }`)[0]?.id ?? r.target,
      status,
      ...(status === 'running' && progress !== undefined ? { progress } : {}),
      startedBy: r.person,
      startedByName: r.name ?? r.person,
      startedAt: r.startedAt,
      ...(r.endedAt ? { endedAt: r.endedAt } : {}),
      ...(r.message ? { message: r.message } : {}),
      created,
    };
  }

  /** Track runs (spec 3.4): the runs on objects the principal may read, newest first. Optionally one object's, or only those not ended. */
  runs(principal: Principal, filter: { object?: string; active?: boolean } = {}): RunView[] {
    this.authorize(principal);
    const object = filter.object ? this.resolveFor(principal, filter.object) : undefined;
    const rows = this.q(`SELECT ?run ?target WHERE { GRAPH ?run { ?run a p:Run ; p:target ?target ; prov:startedAtTime ?at ; p:runStatus ?s } ${object ? `FILTER(?target = <${object}>)` : ''}
        ${filter.active ? 'FILTER(?s IN (p:RunStatus-queued, p:RunStatus-running))' : ''} } ORDER BY DESC(?at) DESC(STRLEN(STR(?run))) DESC(?run)`);
    const hidden = this.hidden(principal);
    return rows.filter((r) => !hidden.has(this.typeOf(r.target).type) && this.visible(principal, r.target)).map((r) => this.runView(r.run));
  }

  /** One run, when the principal may read its object. */
  run(principal: Principal, run: string): RunView {
    this.authorize(principal);
    const view = this.runView(run.includes('://') ? run : `${this.dataNamespace}run/${run}`);
    if (!this.visible(principal, view.object)) throw new GatewayError(404, ['No such run']);
    if (!this.canRead(principal, this.typeOf(view.object).type)) throw new GatewayError(403, ['Your role cannot read this object']);
    return view;
  }

  /** Notifications (spec 3.4): the principal's own, newest first. */
  notifications(principal: Principal): NotificationView[] {
    this.authorize(principal);
    return this.q(`SELECT ?n ?title ?message ?run ?status ?warning ?target ?id ?at ?readAt WHERE { GRAPH ?n { ?n a p:Notification ; p:recipient <${principal.person}> ; p:title ?title ;
        p:message ?message ; p:target ?target ; prov:generatedAtTime ?at OPTIONAL { ?n p:about ?run } OPTIONAL { ?n p:readAt ?readAt } OPTIONAL { ?n p:isWarning ?warning } }
        OPTIONAL { GRAPH ?run { ?run p:runStatus ?status } } OPTIONAL { ?target p:identifier ?id } } ORDER BY DESC(?at) DESC(STRLEN(STR(?n))) DESC(?n)`).map((r) => ({
      notification: r.n,
      title: r.title,
      message: r.message,
      status: (r.warning === 'true' ? 'warning' : r.status === `${NS.p}RunStatus-failed` ? 'failed' : 'succeeded') as NotificationView['status'],
      ...(r.status ? { run: r.run } : {}),
      object: r.target,
      objectIdentifier: r.id ?? r.target,
      at: r.at,
      read: Boolean(r.readAt),
    })).map((n) => {
      const needsYou = n.status !== 'succeeded';
      const clearedBy = this.q(`SELECT ?method ?label WHERE { GRAPH <${n.notification}> { <${n.notification}> p:clearedBy ?method } ?method rdfs:label ?label } ORDER BY ?label`)
        .map((c) => ({ method: c.method, label: c.label }));
      return { ...n, kind: needsYou ? ('needsYou' as const) : ('done' as const), ...(clearedBy.length ? { clearedBy } : {}) };
    });
  }

  /** Marks the principal's unread notifications read: the ones given, or all. Returns how many changed. */
  markRead(principal: Principal, notifications?: string[]): number {
    this.authorize(principal);
    const unread = this.notifications(principal).filter((n) => !n.read && (!notifications || notifications.includes(n.notification)));
    if (notifications?.some((id) => !this.notifications(principal).some((n) => n.notification === id))) throw new GatewayError(404, ['No such notification for you']);
    if (!unread.length) return 0;
    const at = this.now();
    const added = unread.map((n) => quad(namedNode(n.notification), namedNode(`${NS.p}readAt`), xsdDateTime(at), namedNode(n.notification)));
    this.options.journal?.append('notification', at, [], added);
    for (const q of added) this.graph.store.add(q);
    return unread.length;
  }

  /** Every commit, oldest first. */
  commits(): { commit: string; method: string; target: string; person: string; actedAs: string[]; at: string; account?: string; alongWith?: string[] }[] {
    // Each commit once, with every holding it was allowed through (spec 3.3, Whose capacity, recorded).
    const rows = this.q(`SELECT ?commit ?method ?target ?person (GROUP_CONCAT(STR(?held); separator=" ") AS ?held) ?at (SAMPLE(?signed) AS ?account) WHERE { GRAPH ?commit {
        ?commit a p:Commit ; p:method ?method ; p:target ?target ; prov:wasAssociatedWith ?person ; p:actedAs ?held ; prov:startedAtTime ?at .
        OPTIONAL { ?commit p:signedInAs ?signed } } }
        GROUP BY ?commit ?method ?target ?person ?at ORDER BY ?at STRLEN(STR(?commit)) ?commit`)
      .map(({ held, account, ...rest }) => ({ ...rest, actedAs: held.split(' ').sort(), ...(account ? { account } : {}) })) as { commit: string; method: string; target: string; person: string; actedAs: string[]; at: string; account?: string }[];
    // A set method's commit also names the set's other objects (spec 5.4, Acting on a set).
    const along = new Map<string, string[]>();
    for (const r of this.q(`SELECT ?commit ?o WHERE { GRAPH ?commit { ?commit p:alongWith ?o } } ORDER BY ?o`)) along.set(r.commit, [...(along.get(r.commit) ?? []), r.o]);
    return rows.map((r) => (along.has(r.commit) ? { ...r, alongWith: along.get(r.commit) } : r)) as never;
  }
}
