import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { GatewayError, type Gateway, type Principal } from './gateway';

/**
 * The gateway over the Model Context Protocol, for agents (platform spec section 3.4, Transport).
 * One server per principal. The tools are the gateway's requests, so an agent works under
 * exactly the same permissions, rules and audit trail as a person.
 */

function result(run: () => unknown | Promise<unknown>) {
  return Promise.resolve()
    .then(run)
    .then(
      (value) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] }),
      (error: unknown) => {
        if (!(error instanceof GatewayError)) throw error;
        return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ reasons: error.reasons }) }] };
      },
    );
}

export function createMcpServer(gateway: Gateway, connected: Principal): McpServer {
  const server = new McpServer({ name: 'pablo-gateway', version: '0.1.0' });
  // The principal of each request, with the name and version the client declared when it connected: an outside agent's
  // commits record them (spec 3.4, Outside agents, Audit).
  const as = (reason?: string): Principal => {
    const client = server.server.getClientVersion();
    return { ...connected, ...(client ? { client: { name: client.name, version: client.version } } : {}), ...(reason ? { reason } : {}) };
  };

  server.registerTool(
    'describe_ontology',
    {
      title: 'Describe the ontology',
      description: 'Object types you may read, with their state dimensions and values, the methods on each with their inputs, and their relationships read both ways: what each contains, is part of or is related to, and which hold at most one object.',
      annotations: { readOnlyHint: true },
    },
    () => result(() => gateway.describe(as())),
  );

  server.registerTool(
    'list_todo',
    {
      title: 'To do',
      description: 'Objects with work waiting for you: tasks you can run now, and urgent objects. Nearest deadline first.',
      annotations: { readOnlyHint: true },
    },
    () => result(() => gateway.todo(as())),
  );

  server.registerTool(
    'find_objects',
    {
      title: 'Find objects',
      description: 'Objects of a type, optionally filtered by state. Use short names, such as type "DataQuery" and state { "dataQueryStatus": "DataQueryStatus-open" }, or full IRIs.',
      inputSchema: { type: z.string(), state: z.record(z.string(), z.string()).optional() },
      annotations: { readOnlyHint: true },
    },
    ({ type, state = {} }) =>
      result(() =>
        gateway.find(as(), gateway.term(type), Object.fromEntries(Object.entries(state).map(([k, v]) => [gateway.term(k), gateway.stateTerm(v)]))),
      ),
  );

  server.registerTool(
    'search_objects',
    {
      title: 'Search',
      description:
        'Finds objects you may read from a short query, read against the ontology: identifiers ("SC-003"), type names ("open queries"), ' +
        'state values ("serious adverse events"), links ("cases for P-101") and words in their records ("pneumonia"). ' +
        'Plain language works, such as "list all of my queries": a connected model understands it from the vocabulary you may read. ' +
        'Returns who understood the query and how, and why each object matched, best first.',
      inputSchema: { query: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ query }) => result(() => gateway.search(as(), query)),
  );

  server.registerTool(
    'ask',
    {
      title: 'Ask',
      description:
        'Answers a question about the objects you may read, such as "why can\'t I unblind PT-03?" or "how many serious cases came from SITE-2?". ' +
        'A connected model reads through the gateway as you and cites the objects its answer rests on. Changes nothing. ' +
        'Without a connected model, the question is searched instead, and the result says so.',
      inputSchema: { question: z.string(), earlier: z.array(z.object({ question: z.string(), answer: z.string() })).optional(), about: z.array(z.string()).max(10).optional() },
      annotations: { readOnlyHint: true },
    },
    ({ question, earlier, about }) => result(() => gateway.ask(as(), question, earlier ?? [], about ?? [])),
  );

  server.registerTool(
    'read_object',
    {
      title: 'Read an object',
      description: 'An object by identifier, such as "SC-003": its title, state, properties and last change, and every relationship end with the objects at the other end, contained objects first, as your role may see them.',
      inputSchema: { id: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => result(() => gateway.read(as(), id)),
  );

  server.registerTool(
    'offer_methods',
    {
      title: 'Offer methods',
      description: 'The methods on an object, each available or blocked with the reasons it is blocked.',
      inputSchema: { id: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => result(() => gateway.methods(as(), id)),
  );

  server.registerTool(
    'compose_method',
    {
      title: 'Compose a method',
      description: 'What a method needs before it can run on an object: each input with its kind, choices and default, the method\'s interaction archetype, and its steps by rule, each a problem class.',
      inputSchema: { id: z.string(), method: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ id, method }) => result(() => gateway.compose(as(), id, gateway.term(method))),
  );

  server.registerTool(
    'choose_steps',
    {
      title: 'Choose steps',
      description: 'A run\'s steps for a method on an object: each a problem class with why and the inputs it covers, who chose them (the rules, a pin to the rules, or a connected model within the gateway\'s checks), and any pick that only one qualifies for, taken.',
      inputSchema: { id: z.string(), method: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ id, method }) => result(() => gateway.chooseSteps(as(), id, gateway.term(method))),
  );

  server.registerTool(
    'preview_method',
    {
      title: 'Preview a method',
      description: 'What running a method would change, without saving anything: every value from old to new and every object created, or the reasons it would fail.',
      inputSchema: { id: z.string(), method: z.string(), inputs: z.record(z.string(), z.string()).optional() },
      annotations: { readOnlyHint: true },
    },
    ({ id, method, inputs = {} }) => result(() => gateway.preview(as(), id, gateway.term(method), inputs)),
  );

  server.registerTool(
    'commit_method',
    {
      title: 'Commit a method',
      description:
        'Runs one method on one object, such as method "AnswerQuery" on "Q-01" with inputs { "answer": "..." }. ' +
        'Checks your role, the inputs and the preconditions, applies the effects, validates the result and records the commit. ' +
        'Nothing changes if any step fails; the reasons are returned. Give proposal when the inputs started from a propose_inputs proposal. ' +
        'An outside agent gives reason, why it acts, in its own words, every time; where the method only lets it propose, its commit becomes a proposal ' +
        'for the person who answers for it, and the result says so (proposedTo).',
      inputSchema: {
        id: z.string(),
        method: z.string(),
        inputs: z.record(z.string(), z.string()).optional(),
        proposal: z.string().optional(),
        reason: z.string().optional().describe('Why you run this method, in your own words. Required of outside agents, and recorded with the commit.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ id, method, inputs = {}, proposal, reason }) => result(() => gateway.commit(as(reason), id, gateway.term(method), inputs, undefined, undefined, proposal)),
  );

  server.registerTool(
    'draft_method',
    {
      title: 'Draft a method',
      description:
        'For a method that produces a draft, such as "GenerateNarrative" on "SC-003": the connected model writes the draft from what you may read. ' +
        'The draft is recorded and changes nothing. Only a person accepts or discards it, so an agent cannot commit it.',
      inputSchema: { id: z.string(), method: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ id, method }) => result(() => gateway.draft(as(), id, gateway.term(method))),
  );

  server.registerTool(
    'propose_inputs',
    {
      title: 'Propose with skills',
      description:
        'Runs the approved skills that serve a method, such as "RunTrialSimulation" on ["SSC-1"] or "CompareStudyScenarios" on ["SSC-1", "SSC-2", "SSC-3"], ' +
        'as you: each proposes input values, or recommends one of the set, with its reasoning and the objects it rests on. ' +
        'The proposal is recorded and changes nothing. Pass it to commit_method only with values you checked; you are accountable for every value you commit.',
      inputSchema: { ids: z.array(z.string()).min(1).max(50), method: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ ids, method }) => result(() => gateway.propose(as(), ids, gateway.term(method))),
  );

  server.registerTool(
    'track_runs',
    {
      title: 'Track runs',
      description:
        'Background runs, such as signal detection, newest first: each run\'s status (queued, running, succeeded or failed), progress while it runs, ' +
        'and what it found or why it failed once it ends. Optionally only one object\'s runs, by identifier, or only runs that have not ended.',
      inputSchema: { id: z.string().optional(), active: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    ({ id, active }) => result(() => gateway.runs(as(), { object: id, active })),
  );

  server.registerTool(
    'list_notifications',
    {
      title: 'Notifications',
      description: 'Your notifications, newest first, such as a background run you started ending, with which are unread.',
      annotations: { readOnlyHint: true },
    },
    () => result(() => gateway.notifications(as())),
  );

  server.registerTool(
    'mark_notifications_read',
    {
      title: 'Mark notifications read',
      description: 'Marks your notifications read: the ones given by their IRIs, or all of them. Returns how many changed.',
      inputSchema: { notifications: z.array(z.string()).optional() },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ notifications }) => result(() => ({ marked: gateway.markRead(as(), notifications) })),
  );

  return server;
}
