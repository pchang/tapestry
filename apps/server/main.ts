import { askingModelFromEnvironment, askModelFromEnvironment, drafterFromEnvironment, nextStepModelFromEnvironment, searchModelFromEnvironment, skillModelFromEnvironment } from '@tapestry/adapter-anthropic';
import { signInFromEnvironment } from '@tapestry/core/gateway/auth';
import { agentTokensFromEnvironment } from '@tapestry/core/gateway/agentTokens';
import { createGatewayServer } from '@tapestry/core/gateway/http';
import { LIFE_SCIENCES } from '@tapestry/template-life-sciences';
import { STUDIO } from '@tapestry/template-studio';
import { join } from 'node:path';
import { checkWorldDescription, openGateway, openPackage, worldPublisher } from '@tapestry/core/gateway/node';
import { githubRepository, PublishError, type PublishingRepository } from '@tapestry/core/gateway/github';
import { PackageError } from '@tapestry/core/gateway/worldPackage';
import { Worlds } from '@tapestry/core/gateway/worlds';

/**
 * Starts the gateway with the ontology, the seed graph and its journal (deployment.md, Configuration).
 *   PORT or TAPESTRY_GATEWAY_PORT  port to listen on (default 8787; Cloud Run sets PORT)
 *   TAPESTRY_GATEWAY_JOURNAL  the main world's journal file (default var/journal.jsonl). Delete it to start again from the seed.
 *   TAPESTRY_WORLDS_DIR       the other journaled worlds' journals, each at <name>/journal.jsonl (default var/worlds)
 *   TAPESTRY_GATEWAY_DEV=1    development mode, on one's own machine only: principals come from the X-Tapestry-Person header, acting with every role that person holds
 *   TAPESTRY_OIDC_CLIENT_ID, TAPESTRY_OIDC_CLIENT_SECRET, TAPESTRY_PUBLIC_URL, TAPESTRY_SESSION_SECRET, TAPESTRY_ACCESS_EMAILS, TAPESTRY_ACCESS_DOMAINS
 *                        sign-in with Google (platform spec 3.4, Identity)
 *   TAPESTRY_DEMO_PERSONAS=1  a demo deployment with synthetic data: signed-in accounts act as any person; development signatures
 *   TAPESTRY_STATIC_DIR       the built page, served from the same origin (default: none)
 *   TAPESTRY_ANTHROPIC_API_KEY  connects Claude to draft, to understand searches and to answer questions (platform spec 3.4 and 5.2)
 *   TAPESTRY_AGENT_TOKEN_ISSUER, TAPESTRY_AGENT_TOKEN_JWKS  accept outside agents' access tokens from this identity provider, for the
 *                        audience TAPESTRY_PUBLIC_URL/mcp (platform spec 3.4, Outside agents)
 *   TAPESTRY_PUBLISH_REPOSITORY, TAPESTRY_PUBLISH_BRANCH, TAPESTRY_PUBLISH_TOKEN  the publishing repository on GitHub, as owner/name, the
 *                        branch (default: its default branch) and a token that may write its contents (platform spec 3.4, Publishing a world)
 *   TAPESTRY_WORLD_PACKAGE   a published world package's folder: serve that world alone, in place of the templates (deployment.md, Launching)
 */
const port = Number(process.env.PORT ?? process.env.TAPESTRY_GATEWAY_PORT ?? 8787);
const journal = process.env.TAPESTRY_GATEWAY_JOURNAL ?? 'var/journal.jsonl';
const worldsDir = process.env.TAPESTRY_WORLDS_DIR?.trim() || 'var/worlds';
const developmentMode = process.env.TAPESTRY_GATEWAY_DEV === '1';
const demoPersonas = process.env.TAPESTRY_DEMO_PERSONAS === '1';
const signIn = signInFromEnvironment();
const staticDir = process.env.TAPESTRY_STATIC_DIR?.trim() || undefined;
const agentTokens = agentTokensFromEnvironment();

// A deployment never runs open: outside development mode it needs sign-in (deployment.md, Configuration).
if (!developmentMode && !signIn) {
  console.error('Refusing to start: set TAPESTRY_OIDC_CLIENT_ID and the other sign-in settings, or TAPESTRY_GATEWAY_DEV=1 on your own machine.');
  process.exit(1);
}
if (developmentMode && signIn) {
  console.error('Refusing to start: development mode and sign-in are exclusive. Unset TAPESTRY_GATEWAY_DEV for a deployment.');
  process.exit(1);
}

/** Refuses to start, naming why: a setting is wrong, and the deployment must not run as if it were right. */
function refuse(message: string, reasons: string[] = []): never {
  console.error([`Refusing to start: ${message}`, ...reasons.map((r) => `  - ${r}`)].join('\n'));
  process.exit(1);
}

// The publishing repository (deployment.md, Publishing and launching), checked now so a publish never fails for a setting.
const publishRepository = process.env.TAPESTRY_PUBLISH_REPOSITORY?.trim();
const publishToken = process.env.TAPESTRY_PUBLISH_TOKEN?.trim();
if (Boolean(publishRepository) !== Boolean(publishToken)) refuse('set both TAPESTRY_PUBLISH_REPOSITORY and TAPESTRY_PUBLISH_TOKEN, or neither.');
let publishing: PublishingRepository | undefined;
if (publishRepository && publishToken) {
  try {
    publishing = await githubRepository({ repository: publishRepository, branch: process.env.TAPESTRY_PUBLISH_BRANCH, token: publishToken });
  } catch (error) {
    if (error instanceof PublishError) refuse('the publishing repository is not usable.', error.reasons);
    throw error;
  }
}

const drafter = drafterFromEnvironment();
const askingModel = askingModelFromEnvironment();
const searchModel = searchModelFromEnvironment();
const askModel = askModelFromEnvironment();
const skillModel = skillModelFromEnvironment();
const nextStepModel = nextStepModelFromEnvironment();
// Development signatures are never valid; they are taken only on one's own machine or in a demo deployment (platform spec 3.4).
// The life sciences template, until projects choose their own (product spec section 3).
const models = {
  developmentSignatures: developmentMode || (Boolean(signIn) && demoPersonas),
  drafter,
  searchModel,
  askModel,
  skillModel,
  nextStepModel,
  askingModel,
  checkWorld: checkWorldDescription,
  ...(publishing ? { publish: worldPublisher(publishing) } : {}),
};

// A published world package, launched (deployment.md, Publishing and launching): that world alone, in its published look.
const packageFolder = process.env.TAPESTRY_WORLD_PACKAGE?.trim();
let launched: ReturnType<typeof openPackage> | undefined;
if (packageFolder) {
  try {
    launched = openPackage(packageFolder, journal, models);
  } catch (error) {
    if (error instanceof PackageError) refuse(`the world package at ${packageFolder} cannot be served.`, error.reasons);
    throw error;
  }
}
const mainName = launched ? launched.manifest.world.name : LIFE_SCIENCES.world;
const gateway = launched ? launched.gateway : openGateway(journal, LIFE_SCIENCES, models);
// The main world, at /worlds/<name>/ and at the root (deployment.md, Worlds). Preview worlds join it as they are asked for.
const worlds = new Worlds({ name: mainName, gateway, ...(launched?.look ? { look: launched.look } : {}) });
// The Studio, where a team describes its world (spec/domain-studio.md): a journaled world of its own (deployment.md, The journal).
// A launched package is served alone.
const studioJournal = join(worldsDir, STUDIO.world, 'journal.jsonl');
const studio = launched ? undefined : openGateway(studioJournal, STUDIO, models);
if (studio) worlds.serve(STUDIO.world, studio);
const server = createGatewayServer(worlds, { developmentMode, signIn, demoPersonas, staticDir, agentTokens });
server.listen(port, () => {
  console.log(`Tapestry gateway on http://localhost:${port} (HTTP at /api, MCP at /mcp${staticDir ? ', the page at /' : ''})`);
  const replayed = gateway.commits().length;
  if (launched) console.log(`World package ${packageFolder}: ${launched.manifest.world.label}, published ${launched.manifest.publishedAt} from ${launched.manifest.object}.`);
  console.log(`Main world: ${mainName}, also at /worlds/${mainName}/.`);
  console.log(`Journal: ${journal}. ${replayed} ${replayed === 1 ? 'commit' : 'commits'} replayed.`);
  if (studio) {
    const studioReplayed = studio.commits().length;
    console.log(`Studio at /worlds/${STUDIO.world}/. Journal: ${studioJournal}. ${studioReplayed} ${studioReplayed === 1 ? 'commit' : 'commits'} replayed.`);
  }
  console.log(publishing ? `Publishing to ${publishing.repository}, branch ${publishing.branch}.` : 'No publishing repository is set: Publish is not offered.');
  console.log(drafter ? `Drafting with ${drafter.model}.` : 'No drafting model is connected: methods that produce drafts are refused.');
  console.log(searchModel ? `Searches understood by ${searchModel.model}.` : 'No search model is connected: searches are read against the ontology.');
  console.log(askModel ? `Questions answered by ${askModel.model}.` : 'No ask model is connected: questions are searched.');
  console.log(skillModel ? `Skills run by ${skillModel.model}.` : 'No skill model is connected: skills run their reference procedures.');
  console.log(askingModel ? `Conversations held by ${askingModel.model}.` : 'No asking model is connected: Talk it through methods are refused.');
  console.log(nextStepModel ? `Next steps chosen by ${nextStepModel.model}.` : 'No next step model is connected: next steps come in To do order.');
  console.log(agentTokens ? `Outside agents: tokens from ${agentTokens.metadata().authorization_servers[0]}.` : 'No outside agents: no token issuer is set.');
  console.log(
    signIn
      ? `Sign-in with Google${demoPersonas ? ', demo deployment: accounts act as any person, and nothing here is real data' : ''}.`
      : 'Development mode: principals come from request headers. Never use this with real data.',
  );
});
