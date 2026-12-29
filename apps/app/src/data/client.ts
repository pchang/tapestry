import { apiBase } from './worldAddress';
import type { MethodOption } from '@pablo/core/ontology/methods';
import type { BriefingDraft, DraftQuestion } from '@pablo/core/ontology/briefingDraft';
import type { AskTurn } from '@pablo/core/gateway/ask';
import type { ListAttribute, ListStatistic, ListSummary, AgentActivity, AskResult, BriefingFigure, BriefingFigures, BriefingPart, BriefingStep, BriefingView, CommitResult, DraftedOverview, OverviewAuthoring, OverviewPreview, ProposedOverview, StartingPointView, Journey, JourneyStatus, ProposalView, SkillProposals, ComparisonView, ConversationView, DraftView, FormField, HomeView, ObjectForm, MethodComposition, StepChoice, NavigationDomain, HandedOnView, NextStepsResult, NextStepView, NotificationView, ObjectSummary, ObjectView, Principal, RelationshipEnd, RunView, SearchResult, SetMethodOption, ToDoItem, World, TalkStart } from '@pablo/core/gateway/gateway';

/**
 * How the experience layer talks to the gateway. Two implementations share this interface:
 * HTTP to a running gateway, and the gateway running inside the page for previews (platform
 * spec section 3.4). Every request is made as a principal; the gateway enforces the rules.
 */

import type { WholeFrom, WholeStart } from '@pablo/core/gateway/whole';
export type { WholeFrom, WholePart, WholeStart } from '@pablo/core/gateway/whole';
export type { BriefingDraft, DraftQuestion, ListAttribute, ListStatistic, ListSummary, AgentActivity, AskResult, AskTurn, BriefingFigure, BriefingFigures, BriefingPart, BriefingStep, BriefingView, CommitResult, DraftedOverview, OverviewAuthoring, OverviewPreview, ProposedOverview, StartingPointView, Journey, JourneyStatus, ProposalView, SkillProposals, ComparisonView, ConversationView, DraftView, FormField, HomeView, ObjectForm, SetMethodOption, SearchResult, MethodComposition, StepChoice, MethodOption, NavigationDomain, HandedOnView, NextStepsResult, NextStepView, NotificationView, ObjectSummary, ObjectView, Principal, RelationshipEnd, RunView, ToDoItem, World, TalkStart };

/** A refusal from the gateway, with its reasons for the person. */
export class RefusedError extends Error {
  /** The HTTP status, over HTTP: 401 means the person must sign in (platform spec 3.4, Identity). */
  constructor(
    readonly reasons: string[],
    readonly status?: number,
  ) {
    super(reasons.join('; '));
  }
}

/**
 * Who the page is acting for (design system spec 4.1, Signing in): a preview or development, where anyone may be acted
 * as; a demo deployment, signed in and acting as any person; or a signed-in account acting as its own person.
 */
export type Me =
  | { mode: 'preview' | 'development' }
  | { mode: 'demo'; account: { email: string; name: string } }
  | { mode: 'signed-in'; account: { email: string; name: string }; person: Person };

export interface Person {
  person: string;
  name: string;
  /**
   * Every role the person holds, each a role or a variant of one, with the work domain it is mainly in, which groups people
   * in Profile (platform spec 3.3, Many hats).
   */
  roles: { role: string; label: string; variantOf?: string; variantOfLabel?: string; domain?: string; domainLabel?: string }[];
}

export interface GatewayClient {
  /** Who the page acts for. Rejects with RefusedError, status 401, when the person must sign in. */
  me(): Promise<Me>;
  /** The served world's namespaces, in which short names in addresses are read (platform spec 3.1, Namespace). */
  world(): Promise<World>;
  /** The people to act as, for the persona switcher in development, previews and demo deployments. */
  people(): Promise<Person[]>;
  navigation(principal: Principal): Promise<NavigationDomain[]>;
  todo(principal: Principal): Promise<ToDoItem[]>;
  /** Each person's homepage: their world's health, where things stand, and how they are keeping up (platform spec 5.1, Home). */
  home(principal: Principal): Promise<HomeView>;
  /** A metric and exactly the objects it counts (platform spec 5.1, Home). */
  metricObjects(principal: Principal, metric: string): Promise<{ metric: HomeView['metrics'][number]; objects: ObjectSummary[] }>;
  /** How the person is briefed on an object: what opens its overview, or null when its type has no briefing (platform spec 3.3, Briefings). */
  brief(principal: Principal, object: string): Promise<BriefingView | null>;
  /** The verdict of an object's briefing, worded by the connected model where its sentence passes the gateway's checks. */
  verdict(principal: Principal, object: string): Promise<BriefingView['verdict'] | null>;
  /** For an owner of the object's type: how a role is briefed on it, what a draft may be made from, and who decides on one. */
  overviewAuthoring(principal: Principal, object: string, role?: string): Promise<OverviewAuthoring>;
  /** A connected model drafts a briefing for a role. Nothing in the graph changes. */
  draftOverview(principal: Principal, object: string, role: string): Promise<DraftedOverview>;
  /** The model writes one question of a draft again, by what the person says is wrong with it. */
  redraftQuestion(principal: Principal, object: string, draft: BriefingDraft, question: number, said: string): Promise<{ question: DraftQuestion; model: string }>;
  /** A draft seen as an overview of an object, beside the one its role is given now. */
  previewOverview(principal: Principal, object: string, draft: BriefingDraft): Promise<OverviewPreview>;
  /** Sends a draft for approval, as a proposed change set. */
  proposeOverview(principal: Principal, object: string, draft: BriefingDraft): Promise<CommitResult>;
  /** The overview a change set would put in use, for an owner of its type. */
  proposedOverview(principal: Principal, changeSet: string): Promise<ProposedOverview>;
  /** Exactly the objects a figure of an object's briefing counts, or one part of it. */
  briefingObjects(principal: Principal, object: string, figure: string, part?: string): Promise<{ label: string; comment: string; objects: ObjectSummary[] }>;
  find(principal: Principal, type: string): Promise<ObjectSummary[]>;
  /** A type's names, singular and plural, for a list of its objects. */
  describeType(principal: Principal, type: string): Promise<{ type: string; label: string; pluralLabel: string }>;
  /** Search (platform spec 5.2): how the query was understood, and the objects it found, best first. */
  /** With understand 'ontology', the model is not asked, as for the suggestions under the search field. */
  search(principal: Principal, query: string, options?: { understand?: 'model' | 'ontology' }): Promise<SearchResult>;
  /** Ask (platform spec 5.2, Asking a question): a connected model's answer and the objects it cites, or the search it fell back to. */
  /** Earlier turns of the conversation go with the question, so a follow-up is understood. */
  /** About: identifiers of the objects the question is asked from (platform spec 5.2, About an object). */
  ask(principal: Principal, question: string, earlier?: AskTurn[], about?: string[], within?: string[]): Promise<AskResult>;
  /** What a list of objects can be narrowed by (platform spec 5.2, Narrowing a list). */
  describeList(principal: Principal, objects: string[]): Promise<ListAttribute[]>;
  /** The statistics of a list of one type, of the objects shown when it is narrowed; null when it has none (platform spec 5.2, Summary of a list). */
  summarizeList(principal: Principal, objects: string[], shown?: string[]): Promise<ListSummary | null>;
  /** Next steps (platform spec 5.4): what the principal's commits opened to them, chosen by a connected model or in To do order. */
  nextSteps(principal: Principal, commits: string[]): Promise<NextStepsResult>;
  /** Rejects with RefusedError when the principal may not read the object. */
  read(principal: Principal, object: string): Promise<ObjectView>;
  /** The methods on an object, each available or blocked with its reasons. */
  methods(principal: Principal, object: string): Promise<MethodOption[]>;
  compose(principal: Principal, object: string, method: string): Promise<MethodComposition>;
  /** Choose steps (platform spec 3.4): the run's steps with why, who chose them, and the picks taken. */
  chooseSteps(principal: Principal, object: string, method: string): Promise<StepChoice>;
  /** Rejects with RefusedError when the method would fail. */
  preview(principal: Principal, object: string, method: string, inputs: Record<string, string>): Promise<Omit<CommitResult, 'commit'>>;
  /** Rejects with RefusedError when the gateway refuses the commit. */
  commit(principal: Principal, object: string, method: string, inputs: Record<string, string>, signature?: { typedName: string }, draft?: { draft: string; text: string }, proposal?: string): Promise<CommitResult>;
  /** Propose with skills (platform spec 3.3, Skills): each approved skill's proposal for a method on an object or a set, or why it did not run. */
  propose(principal: Principal, objects: string[], method: string): Promise<SkillProposals>;
  /** The form to create an object of a type, inside a parent when given (platform spec 5.3, Creating and editing objects). */
  createForm(principal: Principal, type: string, parent?: string): Promise<ObjectForm>;
  /** What a new object begins from, with its parts: a template, or a document a connected model reads (platform spec 3.3, A whole). */
  startWhole(principal: Principal, type: string, given: { template?: string; blanks?: Record<string, string>; file?: { name: string; data: string } }): Promise<WholeStart>;
  previewCreate(principal: Principal, type: string, values: Record<string, string>, parent?: string, from?: WholeFrom): Promise<Omit<CommitResult, 'commit'>>;
  create(principal: Principal, type: string, values: Record<string, string>, parent?: string, from?: WholeFrom): Promise<CommitResult>;
  /** Why the object cannot be edited now; empty when it can. */
  editBlocks(principal: Principal, object: string): Promise<string[]>;
  editForm(principal: Principal, object: string): Promise<ObjectForm>;
  previewEdit(principal: Principal, object: string, values: Record<string, string>): Promise<Omit<CommitResult, 'commit'>>;
  edit(principal: Principal, object: string, values: Record<string, string>): Promise<CommitResult>;
  /** The set methods a selection qualifies for (platform spec 5.4, Acting on a set). */
  setMethods(principal: Principal, objects: string[]): Promise<SetMethodOption[]>;
  /** Compose a set method for a selection, with its comparison. Rejects with RefusedError when the set does not qualify. */
  composeSet(principal: Principal, objects: string[], method: string): Promise<MethodComposition>;
  previewSet(principal: Principal, objects: string[], method: string, inputs: Record<string, string>): Promise<Omit<CommitResult, 'commit'>>;
  /** Commits a set method once, on the chosen object. */
  commitSet(principal: Principal, objects: string[], method: string, inputs: Record<string, string>, proposal?: string): Promise<CommitResult>;
  /** A connected model drafts the method. Rejects with RefusedError when no model is connected or it declines. */
  draft(principal: Principal, object: string, method: string): Promise<DraftView>;
  discardDraft(principal: Principal, draft: string): Promise<DraftView>;
  /** Reads a draft back, such as when a set-aside process is restored. */
  getDraft(principal: Principal, draft: string): Promise<DraftView>;
  /** Starts or carries on talking a method through with its asking skill (platform spec 3.3, Asking). */
  talk(principal: Principal, object: string, method: string): Promise<ConversationView>;
  /** Where Talk it through starts: the conversation under way, if any, and whether a PDF may be given. Asks nothing of the model. */
  talkStart(principal: Principal, object: string, method: string): Promise<TalkStart>;
  /** The skill drafts from what the person has, a text or a PDF as base64 (platform spec 3.3, Starting from what the person has). */
  draftFrom(principal: Principal, object: string, method: string, given: { text: string } | { file: { name: string; data: string } }): Promise<ConversationView>;
  /** Settles one assumption of the proposal: accepts it, changes it in a sentence, or asks the skill for help with them all. */
  settleAssumption(principal: Principal, conversation: string, part: string, action: { accept: true } | { change: string } | { help: true }): Promise<ConversationView>;
  /** Answers the skill's question; resolves with its next question, or its proposal once it has enough. */
  answer(principal: Principal, conversation: string, text: string): Promise<ConversationView>;
  /** Reads a conversation back, such as when a set-aside process is restored. */
  conversation(principal: Principal, conversation: string): Promise<ConversationView>;
  discardConversation(principal: Principal, conversation: string): Promise<ConversationView>;
  /** Opens the preview world of the world description an object holds (platform spec 3.4, Many worlds): its name and address. */
  previewWorld(principal: Principal, object: string): Promise<{ world: string; address: string }>;
  /** Background runs on objects the principal may read, newest first. */
  runs(principal: Principal, filter?: { object?: string; active?: boolean }): Promise<RunView[]>;
  run(principal: Principal, run: string): Promise<RunView>;
  /** The principal's notifications, newest first. */
  notifications(principal: Principal): Promise<NotificationView[]>;
  /** Marks the given notifications read, or all of them. */
  markRead(principal: Principal, notifications?: string[]): Promise<void>;
}

let client: Promise<GatewayClient> | undefined;

/** The page's client: in-page unless VITE_GATEWAY is "http". The in-page gateway loads only when used. */
export function gatewayClient(): Promise<GatewayClient> {
  client ??=
    import.meta.env.VITE_GATEWAY === 'http'
      ? // The page's own address says which world it shows (deployment.md, Worlds).
        import('./httpClient').then((m) => m.httpClient(apiBase(window.location.pathname)))
      : import('./inPageClient').then((m) => m.inPageClient());
  return client;
}
