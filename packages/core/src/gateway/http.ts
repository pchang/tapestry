import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize as normalizePath, sep } from 'node:path';
import { NS } from '../ontology/ontology';
import { Gateway, GatewayError, type Principal } from './gateway';
import { checkAbout, checkTurns, checkWithin } from './ask';
import { GIVEN_LIMITS } from './asking';
import type { SignIn } from './auth';
import { AgentTokens } from './agentTokens';
import { createMcpServer } from './mcp';
import { compiledWorld } from './node';
import { DescriptionError } from '../ontology/describe';
import { servedLookOf, Worlds, type Admits, type ServedLook, type ServedWorld } from './worlds';
import type { WholeFrom } from './whole';
import { LookError } from '../design/look';

/**
 * JSON over HTTP for the experience layer (platform spec section 3.4, Transport).
 *
 *   GET  /api/ontology                       describe the ontology
 *   GET  /api/navigation                     the domains and object types of the principal's work
 *   GET  /api/todo                           objects with work waiting for the principal
 *   GET  /api/objects?type=Batch             find objects, optionally &<dimension>=<value>
 *   GET  /api/search?q=list+my+queries      search: who understood the query and how, and what it found; &understand=ontology skips the model
 *   POST /api/ask                            ask a question; body { "question": "...", "earlier": [{ "question", "answer" }], "about": ["AE-003"], "within": ["AE-001", "AE-002"] }: an answer with the objects it cites, or the search it fell back to
 *   POST /api/list-attributes                what a list of objects can be narrowed by; body { "objects": ["AE-001", "AE-002"] }
 *   POST /api/list-summary                   the statistics of a list of one type; body { "objects": ["AE-001", …], "shown": ["AE-001"] when narrowed }
 *   GET  /api/objects/:id                    read an object
 *   GET  /api/objects/:id/briefing           how the person is briefed on an object: { "briefing": null } when its type has none
 *   GET  /api/objects/:id/verdict            the briefing's verdict, worded by the connected model where it passes: { "verdict": null } when its type has none
 *   GET  /api/objects/:id/briefing/:figure   exactly the objects a figure counts; ?part= for one part of a spread
 *   GET  /api/objects/:id/overview           for an owner of its type (people only): how a role is briefed on it, what a draft may be made from, and who decides; ?role=
 *   POST /api/objects/:id/overview/draft     a connected model drafts a briefing for a role; changes nothing; body { "role": "..." }
 *   POST /api/objects/:id/overview/question  the model writes one question of a draft again; body { "draft": { ... }, "question": 0, "said": "..." }
 *   POST /api/objects/:id/overview/preview   a draft seen as an overview of this object, beside the one in use; body { "draft": { ... } }
 *   POST /api/objects/:id/overview/send      send a draft for approval, as a proposed change set; body { "draft": { ... } }
 *   GET  /api/objects/:id/proposed-overview  the overview a change set would put in use, for an owner of its type
 *   GET  /api/objects/:id/methods            offer methods
 *   GET  /api/objects/:id/methods/:method    compose a method: its inputs, choices, defaults and archetype
 *   POST /api/objects/:id/methods/:method/preview   preview a method; body { "inputs": { ... } }
 *   POST /api/objects/:id/methods/:method    commit a method; body { "inputs": { ... }, "signature": { "typedName": "..." }, "draft": { "draft": "...", "text": "..." } }
 *   POST /api/objects/:id/methods/:method/draft     a connected model drafts the method; recorded, changes nothing
 *   POST /api/objects/:id/methods/:method/talk      start or carry on talking the method through with its asking skill (people only)
 *   GET  /api/objects/:id/methods/:method/talk-start where Talk it through starts: the conversation under way, if any, and whether a PDF may be given
 *   POST /api/objects/:id/methods/:method/draft-from the skill drafts from what the person has; body { "text": "..." } or { "file": { "name": "...", "data": "<base64>" } }
 *   POST /api/objects/:id/preview-world      open the preview world of the world description the object holds (people only): { "world", "address" }
 *   GET  /api/types/:type/form?parent=:id    the form to create an object of a type, inside a parent when given
 *   POST /api/types/:type/start              what a new object begins from, with its parts; body { "template", "blanks" } or { "file": { "name", "data" } }
 *   POST /api/types/:type/preview            preview a create; body { "values": { ... }, "parent": "...", "from": { ... } }
 *   POST /api/types/:type                    create an object; body { "values": { ... }, "parent": "...", "from": { ... } }
 *   GET  /api/objects/:id/editable           why the object cannot be edited now: { "blocks": [...] }
 *   GET  /api/objects/:id/edit               the form to edit an object, with its current values
 *   POST /api/objects/:id/edit/preview       preview an edit; body { "values": { ... } }
 *   POST /api/objects/:id/edit               edit an object; body { "values": { ... } }
 *   GET  /api/home                           the person's homepage: metrics, lifecycles and work done lately
 *   GET  /api/metrics/:metric                a metric and exactly the objects it counts
 *   POST /api/sets                           the set methods a selection qualifies for; body { "objects": [...] }
 *   POST /api/sets/:method                   compose a set method for a selection; body { "objects": [...] }
 *   POST /api/sets/:method/preview           preview a set method; body { "objects": [...], "inputs": { ... } }
 *   POST /api/sets/:method/commit            commit a set method once; body { "objects": [...], "inputs": { ... } }
 *   GET  /api/drafts/:draft                  read a draft back, such as /api/drafts/1
 *   POST /api/drafts/:draft/discard          discard a draft, such as /api/drafts/1/discard
 *   GET  /api/conversations/:c               read one's own conversation back, such as /api/conversations/1
 *   POST /api/conversations/:c/answer        answer the skill's question; body { "text": "..." }
 *   POST /api/conversations/:c/discard       discard one's own conversation
 *   POST /api/conversations/:c/assumptions   settle one assumption; body { "part": "...", "accept": true } or { "part": "...", "change": "..." }, or { "help": true }
 *   GET  /api/runs?object=P-101&active=true  track background runs, optionally on one object, or only those not ended
 *   GET  /api/runs/:run                      one run, such as /api/runs/1
 *   GET  /api/notifications                  the principal's notifications, newest first
 *   POST /api/notifications/read             mark notifications read; body { "notifications": [...] }, or {} for all
 *   GET  /api/commits                        the history of commits
 *   POST /api/next-steps                     the next steps commits opened to the principal; body { "commits": ["<commit>", ...] }
 *   GET  /api/dev/people                     the seed graph's people and roles (development mode only)
 *   POST /mcp                                the same requests over the Model Context Protocol, for agents
 *   GET  /.well-known/oauth-protected-resource   where an outside agent gets a token for this gateway (RFC 9728)
 *
 * Outside agents (platform spec 3.4, Outside agents) send a bearer access token from the deployment's identity provider.
 * It is verified on every request, and the agent registered with its client acts, in its one role, while it is active.
 *
 *   GET  /api/me                             who the request is signed in as, and whether it is a demo deployment
 *   GET  /api/world                          the served world's namespaces, in which short names are read
 *   GET  /api/look.css                       the stylesheet of the look the world is shown in, when it is opened in one
 *
 * Every world the server serves answers the same at /worlds/<name>/api and /worlds/<name>/mcp, and the main world also at
 * /api and /mcp (deployment.md, Worlds).
 *   GET  /auth/login, /auth/callback, /auth/logout   sign-in with the deployment's OpenID Connect provider
 *   GET  /healthz                            the gateway is up
 *
 * Identity (platform spec 3.4): with sign-in, every request needs a session. The account acts as its own person, with every
 * role they hold (platform spec 3.3, Many hats); in a demo deployment, as any person named by X-Pablo-Person. Without sign-in,
 * development mode reads the person from the X-Pablo-Person header, and otherwise every request is refused. No request names
 * a role.
 * Requests that change anything must be JSON, so another site cannot forge one with the session cookie.
 */

export interface HttpOptions {
  developmentMode: boolean;
  /** Sign-in with the deployment's OpenID Connect provider (deployment.md). */
  signIn?: SignIn;
  /** A demo deployment with synthetic data only: signed-in accounts may act as any person (platform spec 3.4, Identity). */
  demoPersonas?: boolean;
  /** The built page, served from the same origin (deployment.md, Shape). */
  staticDir?: string;
  /** Outside agents' access tokens, when the deployment accepts outside agents (platform spec 3.4, Outside agents). */
  agentTokens?: AgentTokens;
}

/** Accepts full IRIs, or short names in the data namespace: person-chloe. */
const expand = (value: string, namespace: string) => (value.includes('://') ? value : `${namespace}${value}`);

async function principalFrom(gateway: Gateway, req: IncomingMessage, options: HttpOptions): Promise<Principal> {
  // An outside agent proves itself with a short-lived token, never a session or headers (platform spec 3.4, Outside agents).
  const token = AgentTokens.bearer(req);
  if (token) {
    if (!options.agentTokens) throw new GatewayError(401, ['This deployment accepts no outside agents']);
    const client = await options.agentTokens.clientOf(token);
    const agent = gateway.agentWithClient(client);
    if (!agent) throw new GatewayError(403, [`No agent is registered with the client ${client}`]);
    // Checked on every request, before anything else: a suspended agent is stopped at its next request.
    return gateway.admit(agent);
  }
  const person = req.headers['x-pablo-person'];
  if (options.signIn) {
    const account = await options.signIn.account(req);
    if (!account) throw new GatewayError(401, ['Sign in to continue.']);
    if (options.demoPersonas) {
      if (typeof person !== 'string') throw new GatewayError(400, ['Choose a person to act as (demo deployment)']);
      return { person: expand(person, NS.d), account: account.email };
    }
    const own = gateway.personWithEmail(account.email);
    if (!own) throw new GatewayError(403, [`No person in the platform has the email ${account.email}.`]);
    if (!own.roles.length) throw new GatewayError(403, [`${own.name} has no role in the platform.`]);
    return { person: own.person, account: account.email };
  }
  if (!options.developmentMode) throw new GatewayError(401, ['Authentication is required. No sign-in is configured.']);
  if (typeof person !== 'string') throw new GatewayError(401, ['Send the X-Pablo-Person header (development mode)']);
  return { person: expand(person, NS.d) };
}

/** Headers on every response (deployment.md, Shape): no framing by other sites, no referrer elsewhere, no sniffing. */
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "frame-ancestors 'none'",
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttl': 'text/turtle; charset=utf-8',
};

/** Serves the built page: a file under the directory, or the page itself for any other path. Hashed assets are cached. */
function serveStatic(dir: string, pathname: string, headOnly: boolean, res: ServerResponse) {
  const root = normalizePath(dir);
  let file = normalizePath(join(root, decodeURIComponent(pathname)));
  if (file !== root && !file.startsWith(root + sep)) throw new GatewayError(404, ['Not found']);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(root, 'index.html');
  const hashed = file.includes(`${sep}assets${sep}`);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (headOnly) res.end();
  else createReadStream(file).pipe(res);
}

/**
 * The most a request body may hold: a PDF at its 32 MB bound, as base64 inside JSON (spec 3.3, Starting from what the
 * person has), with room for the rest of the body. A larger body is refused before it is read in full.
 */
const BODY_LIMIT = Math.ceil((GIVEN_LIMITS.bytes * 4) / 3) + 64 * 1024;

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > BODY_LIMIT) throw new GatewayError(413, [`A document is at most ${Math.round(GIVEN_LIMITS.bytes / 1024 / 1024)} MB`]);
    chunks.push(chunk as Buffer);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new GatewayError(400, ['The request body is not valid JSON']);
  }
}

function send(res: ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}

/**
 * Answers a request for one of the served worlds (deployment.md, Worlds): /worlds/<name>/api, /worlds/<name>/mcp and the
 * page at /worlds/<name>/, and the main world at /api, /mcp and /. Given one gateway, it is the only world.
 */
export async function handle(served: Worlds | Gateway, options: HttpOptions, req: IncomingMessage, res: ServerResponse) {
  const worlds = served instanceof Worlds ? served : new Worlds({ name: 'main', gateway: served });
  try {
    const url = new URL(req.url ?? '/', 'http://gateway');
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (url.pathname === '/healthz') return send(res, 200, { ok: true });
    if (options.agentTokens && ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'].includes(url.pathname)) {
      return send(res, 200, options.agentTokens.metadata());
    }
    if (parts[0] === 'auth' && parts.length === 2 && options.signIn) return await auth(options.signIn, parts[1], req, res);
    // Anything that changes state must be JSON: a form on another site cannot send that with the session cookie.
    const reading = req.method === 'GET' || req.method === 'HEAD';
    if (!reading && !(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
      throw new GatewayError(415, ['Send JSON, with Content-Type: application/json']);
    }
    // Which world: one the deployment does not serve, or will not admit this request to, is simply not found.
    let world = worlds.main;
    let rest = parts;
    if (parts[0] === 'worlds') {
      const found = parts.length >= 2 ? worlds.find(parts[1]) : undefined;
      if (!found || (found.admits && !(await found.admits(req)))) throw new GatewayError(404, ['Not found']);
      world = found;
      rest = parts.slice(2);
    }
    if (rest[0] !== 'api' && !(rest[0] === 'mcp' && rest.length === 1)) {
      if (options.staticDir && reading) return serveStatic(options.staticDir, parts[0] === 'worlds' ? `/${rest.join('/')}` : url.pathname, req.method === 'HEAD', res);
      throw new GatewayError(404, ['Not found']);
    }
    // In a preview world anyone it admits acts as any of its people, as in development, and no outside agent acts.
    const worldOptions: HttpOptions = world.preview ? { ...options, demoPersonas: Boolean(options.signIn), agentTokens: undefined } : options;
    return await serveWorld(world.gateway, worldOptions, rest, url, req, res, { world, worlds, options });
  } catch (error) {
    return refuse(error, options, res);
  }
}

/**
 * Opens the preview world of the description an object holds (platform spec 3.4, Preview, in detail): named by the digest of
 * the description, built once, connected to the models of the world it is opened from but no asking model, and admitting
 * whoever may read the object there, in development anyone, and in a demo deployment any signed-in account.
 */
async function openPreview(from: ServedWorld, worlds: Worlds, options: HttpOptions, principal: Principal, id: string, req: IncomingMessage) {
  if (AgentTokens.bearer(req)) throw new GatewayError(403, ['Preview is for people: an outside agent cannot act in a preview world']);
  const { object, text } = from.gateway.worldDescription(principal, id);
  // Shown in a look, its stylesheet made now, and named by the description and the look together (spec 3.1, Looks).
  const look = servedLook(from.gateway, principal, id);
  const digest = createHash('sha256').update(text, 'utf8');
  if (look) digest.update(`\n${look.stylesheet}\n${look.logo ?? ''}`, 'utf8');
  const name = `preview-${digest.digest('hex').slice(0, 16)}`;
  const gateway = from.gateway;
  const signIn = options.signIn;
  const admits: Admits = async (r) => {
    if (!signIn) return options.developmentMode;
    const account = await signIn.account(r);
    if (!account) return false;
    if (options.demoPersonas) return true;
    const own = gateway.personWithEmail(account.email);
    return Boolean(own && gateway.mayRead({ person: own.person, account: account.email }, object));
  };
  const world = await worlds.openPreview(name, { object: `${from.name} ${object}`, admits, ...(look ? { look } : {}) }, async () => {
    let description: unknown;
    try {
      description = JSON.parse(text);
    } catch {
      throw new GatewayError(400, ['The world description is not in its fixed form']);
    }
    try {
      return (await compiledWorld(description, gateway.previewModels())).gateway;
    } catch (error) {
      if (error instanceof DescriptionError) throw new GatewayError(400, error.reasons);
      throw error;
    }
  });
  return { world: world.name, address: `/worlds/${world.name}/` };
}

/** The look an object's preview is shown in, its stylesheet made and checked now, or undefined when it has none. */
function servedLook(gateway: Gateway, principal: Principal, id: string): ServedLook | undefined {
  const look = gateway.lookOf(principal, id);
  if (!look) return undefined;
  try {
    return servedLookOf(look);
  } catch (error) {
    if (error instanceof LookError) throw new GatewayError(400, error.reasons);
    throw error;
  }
}

async function serveWorld(gateway: Gateway, options: HttpOptions, parts: string[], url: URL, req: IncomingMessage, res: ServerResponse, served: { world: ServedWorld; worlds: Worlds; options: HttpOptions }) {
  try {
    if (parts[0] === 'mcp') return await mcp(gateway, await principalFrom(gateway, req, options), req, res);
    if (req.method === 'GET' && parts[1] === 'me' && parts.length === 2) return send(res, 200, await me(gateway, req, options));
    // Where short names are read (platform spec 3.1, Namespace): public, like the ontology's own addresses.
    if (req.method === 'GET' && parts[1] === 'world' && parts.length === 2) {
      const look = served.world.look;
      return send(res, 200, { ...gateway.world(), ...(look ? { look: { productName: look.productName, ...(look.logo ? { logo: look.logo } : {}), ...(look.darkLogo ? { darkLogo: look.darkLogo } : {}) } } : {}) });
    }
    // Its look's stylesheet, token values only, made when it opened (spec 3.1, Looks): public, like the brand.
    if (req.method === 'GET' && parts[1] === 'look.css' && parts.length === 2) {
      const look = served.world.look;
      if (!look) throw new GatewayError(404, ['Not found']);
      res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(look.stylesheet);
    }
    if (req.method === 'GET' && parts[1] === 'dev' && parts[2] === 'people' && parts.length === 3) {
      // The people to act as: in development, or for a signed-in account in a demo deployment.
      const allowed = options.signIn ? options.demoPersonas && (await options.signIn.account(req)) : options.developmentMode;
      if (!allowed) throw new GatewayError(404, ['Not found']);
      return send(res, 200, gateway.people().filter((p) => p.roles.length));
    }
    const principal = await principalFrom(gateway, req, options);
    const route = `${req.method} ${parts.slice(1).map((p, i) => (i % 2 === 1 ? ':' : p)).join('/')}`;

    switch (route) {
      case 'GET ontology':
        return send(res, 200, gateway.describe(principal));
      case 'GET navigation':
        return send(res, 200, gateway.navigation(principal));
      case 'GET home':
        return send(res, 200, gateway.home(principal));
      case 'GET metrics/:':
        return send(res, 200, gateway.metricObjects(principal, parts[2]));
      case 'GET todo':
        return send(res, 200, await gateway.todo(principal));
      case 'GET objects': {
        const type = url.searchParams.get('type');
        if (!type) throw new GatewayError(400, ['Give a type, such as ?type=Batch']);
        const state = Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'type').map(([k, v]) => [gateway.term(k), gateway.stateTerm(v)]));
        return send(res, 200, gateway.find(principal, gateway.term(type), state));
      }
      case 'POST ask': {
        const { question, earlier, about, within } = (await body(req)) as { question?: unknown; earlier?: unknown; about?: unknown; within?: unknown };
        return send(res, 200, await gateway.ask(principal, typeof question === 'string' ? question : '', checkTurns(earlier), checkAbout(about), checkWithin(within)));
      }
      case 'POST list-attributes': {
        const { objects } = (await body(req)) as { objects?: unknown };
        return send(res, 200, await gateway.describeList(principal, checkWithin(objects)));
      }
      case 'POST list-summary': {
        const { objects, shown } = (await body(req)) as { objects?: unknown; shown?: unknown };
        return send(res, 200, await gateway.summarizeList(principal, checkWithin(objects), shown === undefined ? undefined : checkWithin(shown)));
      }
      case 'POST next-steps': {
        const { commits } = (await body(req)) as { commits?: unknown };
        const ids = Array.isArray(commits) ? commits.filter((c): c is string => typeof c === 'string' && Boolean(c.trim())) : [];
        if (!ids.length) throw new GatewayError(400, ['Name the commits to find next steps for']);
        return send(res, 200, await gateway.nextSteps(principal, ids));
      }
      case 'GET search':
        return send(res, 200, await gateway.search(principal, url.searchParams.get('q') ?? '', { understand: url.searchParams.get('understand') === 'ontology' ? 'ontology' : 'model' }));
      case 'GET objects/:':
        return send(res, 200, gateway.read(principal, parts[2]));
      case 'POST objects/:/preview-world':
        return send(res, 200, await openPreview(served.world, served.worlds, served.options, principal, parts[2], req));
      case 'GET objects/:/briefing':
        // None for a type with no briefing: nothing to show above its details, which is no error.
        return send(res, 200, { briefing: (await gateway.brief(principal, parts[2])) ?? null });
      case 'GET objects/:/overview':
        return send(res, 200, gateway.overviewAuthoring(principal, parts[2], url.searchParams.get('role') ?? undefined));
      case 'GET objects/:/proposed-overview':
        return send(res, 200, gateway.proposedOverview(principal, parts[2]));
      case 'POST objects/:/overview/:': {
        const { draft, role, question, said } = (await body(req)) as { draft?: unknown; role?: unknown; question?: unknown; said?: unknown };
        if (parts[4] === 'draft') {
          if (typeof role !== 'string' || !role) throw new GatewayError(400, ['Choose the role it is for']);
          return send(res, 200, await gateway.draftOverview(principal, parts[2], role));
        }
        if (parts[4] === 'question') {
          if (typeof question !== 'number' || typeof said !== 'string') throw new GatewayError(400, ['Say which question, and what is wrong with it']);
          return send(res, 200, await gateway.redraftQuestion(principal, parts[2], draft, question, said));
        }
        if (parts[4] === 'preview') return send(res, 200, await gateway.previewOverview(principal, parts[2], draft));
        if (parts[4] === 'send') return send(res, 200, await gateway.proposeOverview(principal, parts[2], draft));
        throw new GatewayError(404, ['Not found']);
      }
      case 'GET objects/:/verdict':
        return send(res, 200, { verdict: (await gateway.verdict(principal, parts[2])) ?? null });
      case 'GET objects/:/briefing/:':
        return send(res, 200, await gateway.briefingObjects(principal, parts[2], parts[4], url.searchParams.get('part') ?? undefined));
      case 'GET objects/:/methods':
        return send(res, 200, await gateway.methods(principal, parts[2]));
      case 'GET objects/:/methods/:':
        return send(res, 200, await gateway.compose(principal, parts[2], gateway.term(parts[4])));
      case 'GET objects/:/methods/:/steps':
        return send(res, 200, await gateway.chooseSteps(principal, parts[2], gateway.term(parts[4])));
      case 'POST objects/:/methods/:/preview': {
        const { inputs = {} } = (await body(req)) as { inputs?: Record<string, string> };
        return send(res, 200, await gateway.preview(principal, parts[2], gateway.term(parts[4]), inputs));
      }
      case 'POST objects/:/methods/:/propose':
        return send(res, 201, await gateway.propose(principal, [parts[2]], gateway.term(parts[4])));
      case 'POST objects/:/methods/:/talk':
        return send(res, 200, await gateway.talk(principal, parts[2], gateway.term(parts[4])));
      case 'GET objects/:/methods/:/talk-start':
        return send(res, 200, await gateway.talkStart(principal, parts[2], gateway.term(parts[4])));
      case 'POST objects/:/methods/:/draft-from': {
        const given = (await body(req)) as { text?: unknown; file?: { name?: unknown; data?: unknown } };
        if (given.text !== undefined && typeof given.text !== 'string') throw new GatewayError(400, ['Give the text as a string']);
        if (given.file !== undefined && (typeof given.file?.name !== 'string' || typeof given.file?.data !== 'string')) throw new GatewayError(400, ['Give the file as { "name", "data" } with the data in base64']);
        return send(res, 201, await gateway.draftFrom(principal, parts[2], gateway.term(parts[4]), given as { text?: string; file?: { name: string; data: string } }));
      }
      case 'POST objects/:/methods/:/draft':
        return send(res, 201, await gateway.draft(principal, parts[2], gateway.term(parts[4])));
      case 'POST objects/:/methods/:': {
        const { inputs = {}, signature, draft, proposal } = (await body(req)) as { inputs?: Record<string, string>; signature?: { typedName: string }; draft?: { draft: string; text: string }; proposal?: unknown };
        return send(res, 201, await gateway.commit(principal, parts[2], gateway.term(parts[4]), inputs, signature, draft, checkProposal(proposal)));
      }
      case 'GET types/:':
        return send(res, 200, gateway.describeType(principal, gateway.term(parts[2])));
      case 'GET types/:/form':
        return send(res, 200, gateway.createForm(principal, gateway.term(parts[2]), url.searchParams.get('parent') ?? undefined));
      case 'POST types/:/start':
        return send(res, 200, await gateway.startWhole(principal, gateway.term(parts[2]), checkStart(await body(req))));
      case 'POST types/:/preview': {
        const given = await body(req);
        return send(res, 200, await gateway.previewCreate(principal, gateway.term(parts[2]), checkValues(given), checkParent(given), checkFrom(given)));
      }
      case 'POST types/:': {
        const given = await body(req);
        return send(res, 201, await gateway.create(principal, gateway.term(parts[2]), checkValues(given), checkParent(given), checkFrom(given)));
      }
      case 'GET objects/:/editable':
        return send(res, 200, { blocks: await gateway.editBlocks(principal, parts[2]) });
      case 'GET objects/:/edit':
        return send(res, 200, await gateway.editForm(principal, parts[2]));
      case 'POST objects/:/edit/:': {
        if (parts[4] !== 'preview') throw new GatewayError(404, ['Not found']);
        return send(res, 200, await gateway.previewEdit(principal, parts[2], checkValues(await body(req))));
      }
      case 'POST objects/:/edit':
        return send(res, 200, await gateway.edit(principal, parts[2], checkValues(await body(req))));
      case 'POST sets':
        return send(res, 200, await gateway.setMethods(principal, checkObjects(await body(req))));
      case 'POST sets/:': {
        return send(res, 200, await gateway.composeSet(principal, checkObjects(await body(req)), gateway.term(parts[2])));
      }
      case 'POST sets/:/preview': {
        const given = await body(req);
        return send(res, 200, await gateway.previewSet(principal, checkObjects(given), gateway.term(parts[2]), checkInputs(given)));
      }
      case 'POST sets/:/propose':
        return send(res, 201, await gateway.propose(principal, checkObjects(await body(req)), gateway.term(parts[2])));
      case 'POST sets/:/commit': {
        const given = await body(req);
        return send(res, 201, await gateway.commitSet(principal, checkObjects(given), gateway.term(parts[2]), checkInputs(given), checkProposal((given as { proposal?: unknown })?.proposal)));
      }
      case 'GET drafts/:':
        return send(res, 200, gateway.getDraft(principal, parts[2]));
      case 'POST drafts/:/discard':
        return send(res, 200, await gateway.discardDraft(principal, parts[2]));
      case 'GET conversations/:':
        return send(res, 200, gateway.conversation(principal, parts[2]));
      case 'POST conversations/:/answer': {
        const { text } = ((await body(req)) ?? {}) as { text?: unknown };
        if (typeof text !== 'string') throw new GatewayError(400, ['Give your answer as text']);
        return send(res, 200, await gateway.answer(principal, parts[2], text));
      }
      case 'POST conversations/:/assumptions': {
        const { part, accept, change, help } = ((await body(req)) ?? {}) as { part?: unknown; accept?: unknown; change?: unknown; help?: unknown };
        if (help === true) return send(res, 200, await gateway.settleAssumption(principal, parts[2], '', { help: true }));
        if (typeof part !== 'string' || !part) throw new GatewayError(400, ['Say which assumption: give its part']);
        if (accept === true) return send(res, 200, await gateway.settleAssumption(principal, parts[2], part, { accept: true }));
        if (typeof change === 'string') return send(res, 200, await gateway.settleAssumption(principal, parts[2], part, { change }));
        throw new GatewayError(400, ['Accept the assumption, change it in a sentence, or ask for help']);
      }
      case 'POST conversations/:/discard':
        return send(res, 200, await gateway.discardConversation(principal, parts[2]));
      case 'GET runs':
        return send(res, 200, gateway.runs(principal, { object: url.searchParams.get('object') ?? undefined, active: url.searchParams.get('active') === 'true' }));
      case 'GET runs/:':
        return send(res, 200, gateway.run(principal, parts[2]));
      case 'GET notifications':
        return send(res, 200, gateway.notifications(principal));
      case 'POST notifications/:': {
        if (parts[2] !== 'read') throw new GatewayError(404, ['Not found']);
        const { notifications } = (await body(req)) as { notifications?: string[] };
        return send(res, 200, { marked: gateway.markRead(principal, notifications) });
      }
      case 'GET commits':
        return send(res, 200, gateway.commits());
      default:
        throw new GatewayError(404, ['Not found']);
    }
  } catch (error) {
    return refuse(error, options, res);
  }
}

function refuse(error: unknown, options: HttpOptions, res: ServerResponse) {
  // An agent refused for want of a valid token is told where to get one (RFC 9728).
  if (error instanceof GatewayError && error.status === 401 && options.agentTokens) {
    const metadata = new URL('/.well-known/oauth-protected-resource', options.agentTokens.metadata().resource).toString();
    res.setHeader('www-authenticate', `Bearer resource_metadata="${metadata}"`);
  }
  if (error instanceof GatewayError) return send(res, error.status, { reasons: error.reasons });
  console.error(error);
  return send(res, 500, { reasons: ['The gateway failed. Nothing was changed.'] });
}

/** Who the request is signed in as (design system spec 4.1, Signing in), so the page knows what to show. */
async function me(gateway: Gateway, req: IncomingMessage, options: HttpOptions) {
  if (!options.signIn) {
    if (!options.developmentMode) throw new GatewayError(401, ['Authentication is required. No sign-in is configured.']);
    return { mode: 'development' };
  }
  const account = await options.signIn.account(req);
  if (!account) throw new GatewayError(401, ['Sign in to continue.']);
  if (options.demoPersonas) return { mode: 'demo', account };
  const person = gateway.personWithEmail(account.email);
  if (!person) throw new GatewayError(403, [`No person in the platform has the email ${account.email}.`]);
  return { mode: 'signed-in', account, person };
}

/** The sign-in routes. A refusal goes back to the page, which shows its reason on the sign-in page. */
async function auth(signIn: SignIn, step: string, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') throw new GatewayError(404, ['Not found']);
  if (step === 'login') return await signIn.start(res);
  if (step === 'logout') return signIn.signOut(res);
  if (step !== 'callback') throw new GatewayError(404, ['Not found']);
  try {
    return await signIn.finish(req, res);
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;
    res.writeHead(302, { ...SECURITY_HEADERS, location: `/?signin=${encodeURIComponent(error.reasons.join(' '))}`, 'cache-control': 'no-store' });
    res.end();
  }
}

/** Stateless Streamable HTTP: each request gets a server bound to its principal. */
async function mcp(gateway: Gateway, principal: Principal, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') throw new GatewayError(404, ['The MCP endpoint takes POST requests']);
  const server = createMcpServer(gateway, principal);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, await body(req));
}

export function createGatewayServer(served: Worlds | Gateway, options: HttpOptions): Server {
  const worlds = served instanceof Worlds ? served : new Worlds({ name: 'main', gateway: served });
  return createServer((req, res) => void handle(worlds, options, req, res));
}

/** The objects of a set, from a request body: identifiers or IRIs (spec 5.4, Acting on a set). */
function checkObjects(given: unknown): string[] {
  const objects = (given as { objects?: unknown })?.objects;
  if (!Array.isArray(objects) || !objects.every((o) => typeof o === 'string') || objects.length > 50) throw new GatewayError(400, ['Give the objects as a list of identifiers']);
  return objects;
}

/** The proposal a commit started from, if any (spec 3.3, Skills). */
function checkProposal(proposal: unknown): string | undefined {
  if (proposal === undefined || proposal === null) return undefined;
  if (typeof proposal !== 'string' || !proposal.trim()) throw new GatewayError(400, ['Give the proposal as its address']);
  return proposal;
}

function checkInputs(given: unknown): Record<string, string> {
  const inputs = (given as { inputs?: unknown })?.inputs ?? {};
  if (typeof inputs !== 'object' || inputs === null || !Object.values(inputs).every((v) => typeof v === 'string')) throw new GatewayError(400, ['Give the inputs as text values']);
  return inputs as Record<string, string>;
}

/** A form's values, from a request body (spec 5.3, Creating and editing objects). */
function checkValues(given: unknown): Record<string, string> {
  const values = (given as { values?: unknown })?.values ?? {};
  if (typeof values !== 'object' || values === null || !Object.values(values).every((v) => typeof v === 'string')) throw new GatewayError(400, ['Give the values as text']);
  return values as Record<string, string>;
}

const isWords = (v: unknown): v is Record<string, string> => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string');

/** What a new object begins from (platform spec 3.3, A whole): a template with its blanks, or a document. */
function checkStart(given: Record<string, unknown>): { template?: string; blanks?: Record<string, string>; file?: { name: string; data: string } } {
  const { template, blanks, file } = given as { template?: unknown; blanks?: unknown; file?: { name?: unknown; data?: unknown } };
  if (template !== undefined && typeof template !== 'string') throw new GatewayError(400, ['Give the template as an identifier']);
  if (blanks !== undefined && !isWords(blanks)) throw new GatewayError(400, ['Give the blanks as an object of text values']);
  if (file !== undefined && (typeof file?.name !== 'string' || typeof file?.data !== 'string')) throw new GatewayError(400, ['Give the file as { "name", "data" } with the data in base64']);
  return { ...(template ? { template } : {}), ...(blanks ? { blanks } : {}), ...(file ? { file: file as { name: string; data: string } } : {}) };
}

/** What a create begins from: a template or a document reading, and the parts left out. */
function checkFrom(given: unknown): WholeFrom | undefined {
  const from = (given as { from?: unknown })?.from;
  if (from === undefined) return undefined;
  const { template, reading, blanks, leftOut } = (from ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => v === undefined || typeof v === 'string';
  if (!text(template) || !text(reading) || (blanks !== undefined && !isWords(blanks)) || (leftOut !== undefined && !(Array.isArray(leftOut) && leftOut.every((k) => typeof k === 'string')))) {
    throw new GatewayError(400, ['Give what it begins from as { "template" or "reading", "blanks", "leftOut" }']);
  }
  return from as WholeFrom;
}

function checkParent(given: unknown): string | undefined {
  const parent = (given as { parent?: unknown })?.parent;
  if (parent !== undefined && typeof parent !== 'string') throw new GatewayError(400, ['Give the parent as an identifier']);
  return parent;
}
