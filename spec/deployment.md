# Deployment

Version 0.11. December 29, 2026. Applies to: Ontology-Driven AI Platform Prompt Specification v0.104, sections 3.4 and 7.

How the platform runs for people to use: one service, with the gateway and the page it serves, a connected Claude model, and sign-in. It is domain-free: a domain brings its ontology and seed graph, not its own deployment.

---

## 1. Shape

- **One container.** It runs the gateway, which serves the HTTP and Model Context Protocol transports (platform spec 3.4) and the built page from the same origin. Its cookies are first-party, and the page needs no settings to find the gateway.
- **The page** is built to call the gateway over HTTP. The in-page preview (platform spec 3.4, Previews) is a separate build and is never deployed this way.
- **Worlds.** The service serves several worlds (platform spec 3.4, Many worlds), each at its own address: the page at `/worlds/<name>/`, its HTTP transport at `/worlds/<name>/api` and its Model Context Protocol transport at `/worlds/<name>/mcp`. The deployment's main world is also at `/`, `/api` and `/mcp`. A world's name is lowercase letters, digits and hyphens. The page reads which world it shows from its own address. A request for a world the service does not serve is not found, the same as a world the person may not reach, so an address says nothing about what else is served.
- **Preview worlds** are built in memory, have no journal and are gone when the service restarts. Whoever may reach one acts as any of its people, as in development: with sign-in, only once signed in, and only where the world admits them; without sign-in, only in development mode. Their signatures are development signatures, never valid.
- **Health.** `GET /healthz` answers when the gateway has loaded the ontology and the journal.
- **Headers.** Every response forbids framing by other sites, sends no referrer to other origins, and turns off content-type sniffing. Pages are never cached; the built page's hashed assets are cached for a year.

## 2. Hosting: Google Cloud Run

The first hosting target is Google Cloud Run, in a project the organization owns.

- **One instance at most,** because the journal has one writer. Scales to zero when idle.
- **HTTPS** from Cloud Run's own address, or a mapped domain. The gateway trusts Cloud Run's forwarded protocol only to build its own sign-in redirect address, which is configured, not guessed.
- **Public ingress, private data.** Cloud Run lets the requests in, and the gateway authenticates every one (platform spec 3.4, Identity).
- **The repository** holds the container definition and a deployment script. The person deploying runs it with their own Google Cloud credentials. Nothing in the repository holds a secret.

## 3. Configuration

| Setting | What it is | Where it lives |
|---|---|---|
| `PABLO_ANTHROPIC_API_KEY` | The deployment's Claude API key, for asking, search and drafting | Secret Manager |
| `PABLO_OIDC_CLIENT_SECRET` | The sign-in client's secret | Secret Manager |
| `PABLO_SESSION_SECRET` | The key that signs session cookies, at least 32 random bytes | Secret Manager |
| `PABLO_PUBLISH_TOKEN` | A GitHub token allowed to write the publishing repository's contents, and nothing else: a fine-grained token for that one repository, with Contents read and write | Secret Manager |
| `PABLO_OIDC_CLIENT_ID` | The sign-in client's id, from Google Cloud's OAuth client | Environment variable |
| `PABLO_PUBLIC_URL` | The service's own address, such as `https://pablo-….run.app`, for the sign-in redirect | Environment variable |
| `PABLO_ACCESS_EMAILS`, `PABLO_ACCESS_DOMAINS` | Who may sign in, comma-separated; at least one must be set | Environment variable |
| `PABLO_DEMO_PERSONAS` | `1` for a demo deployment with synthetic data: accounts act as any person, and development signatures are taken | Environment variable |
| `PABLO_ASK_MODEL`, `PABLO_SEARCH_MODEL`, `PABLO_VERDICT_MODEL`, `PABLO_BRIEFING_MODEL`, `PABLO_READING_MODEL` | The Claude models to use, if not the default | Environment variable |
| `PABLO_GATEWAY_JOURNAL` | Where the main world's journal is written | Environment variable |
| `PABLO_WORLDS_DIR` | The folder of the other journaled worlds' journals, each at `<name>/journal.jsonl` (default `var/worlds`) | Environment variable |
| `PABLO_PUBLISH_REPOSITORY`, `PABLO_PUBLISH_BRANCH` | The publishing repository, as `owner/name` on GitHub, and the branch publishes are committed to (default: the repository's default branch). Without the repository and the token, nothing is published | Environment variable |
| `PABLO_WORLD_PACKAGE` | A published world package's folder: the runtime serves that world alone, in place of the worlds it is built with | Environment variable |
| `PABLO_AGENT_TOKEN_ISSUER`, `PABLO_AGENT_TOKEN_JWKS` | The identity provider that issues outside agents' access tokens, and the address of its published keys. Tokens must be for `PABLO_PUBLIC_URL/mcp`. Without them, the deployment accepts no outside agents | Environment variable |

Without `PABLO_OIDC_CLIENT_ID`, the gateway refuses to start outside development mode, so a deployment never runs without sign-in.

**Outside agents** (platform spec 3.4, Outside agents) are registered twice: as a client of the identity provider, by the deployment's administrators, with the public key the agent's organization gives them; and as an agent in the graph, whose client identifier names that client. The identity provider must issue tokens by the client credentials grant, authenticated with the client's private key (private key JWT), lasting at most fifteen minutes. The gateway publishes where to get one at `/.well-known/oauth-protected-resource`.

## 4. Publishing and launching

**Publishing** (platform spec 3.4, Publishing a world) commits a project's world package to the publishing repository, through GitHub's REST API, as the token's owner. The repository is the deployment's, one for every author; the token is read once at start and never sent to the page. The gateway checks at start that the token reaches the repository and the branch, and refuses to start, naming which, when it does not, so a publish never fails for a setting.

**Launching a package** is running the same container with `PABLO_WORLD_PACKAGE` set to a checkout of the package's folder, such as `PRJ-1`. That world is the main world, at the root and at `/worlds/<name>/`, its journal where the main world's is; no template is served beside it, the Studio included. The gateway refuses to start, naming the reason, when the package's format or runtime version is not its own, when a file is missing, or when a file's digest does not match the manifest. Its settings are those of any deployment: sign-in, and a model if its methods draft or ask.

## 5. The journal

The journal is the record of every commit and audited read (platform spec 3.4, Persistence). Cloud Run's disk is not kept: a new instance starts from the seed graph and an empty journal. Until the journal has durable storage, a Cloud Run deployment is a demo deployment with synthetic data only, and the page says nothing it does is kept beyond the instance. Durable storage for the journal is an open question (platform spec 9). Each journaled world has a journal of its own; no journal holds two worlds. Besides the main world, a deployment serves the templates it is built with as journaled worlds, each at `/worlds/<name>/` from its template's ontology and seed graph, such as the Studio, where a team describes its world (product spec section 3).

A deployment never sets a journal aside. On one's own machine, a change to a world's ontology or seed makes its journal stale, and the gateway refuses to start, naming the journal. `scripts/startup --set-aside-journals` starts it with `PABLO_SET_ASIDE_JOURNALS=1`, which, in development mode only, renames each stale journal to `journal.set-aside-<time>.jsonl` beside it and starts that world from its seed; the gateway refuses to start if the setting is given without `PABLO_GATEWAY_DEV=1`. A journal whose chain is broken is never set aside.

## 6. Version Log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-15 | First version: one container serving the gateway and the page, on Google Cloud Run at one instance, with Google sign-in, secrets in Secret Manager, health and headers, and the journal's limits there. |
| 0.2 | 2026-11-26 | Outside agents: the token issuer and its keys, how an agent is registered at the identity provider and in the graph, and the protected resource metadata. |
| 0.3 | 2026-12-15 | Worlds: each world at its own address, `/worlds/<name>/` with its `api` and `mcp`, the main world also at the root; an unknown world is not found; preview worlds in memory, reached only by someone signed in whom the world admits, or in development; a journal per journaled world. Applies to platform spec 0.60. |
| 0.4 | 2026-12-17 | Journaled worlds besides the main one: a deployment serves the templates it is built with, each from its own journal under `LSH_WORLDS_DIR`. Applies to platform spec 0.63. |
| 0.5 | 2026-12-20 | Settings are named `TAPESTRY_*`, the development header `X-Tapestry-Person`, the sign-in cookies `tapestry_session` and `tapestry_signin`, and the Cloud Run service and its secrets `tapestry` and `tapestry-…`: nothing is named for the platform's first deployment. A deployment made before keeps its secrets under the old names until they are created again under the new. |
| 0.6 | 2026-12-20 | The journal: on one's own machine, `scripts/startup --set-aside-journals` (`TAPESTRY_SET_ASIDE_JOURNALS=1`) sets stale journals aside, renamed beside themselves, and starts those worlds from their seeds; refused outside development mode; a broken journal is never set aside. Applies to platform spec 0.75. |
| 0.7 | 2026-12-20 | Publishing and launching (section 4): the publishing repository's settings, `TAPESTRY_PUBLISH_REPOSITORY`, `TAPESTRY_PUBLISH_BRANCH` and the token in Secret Manager, checked at start; launching a package with `TAPESTRY_WORLD_PACKAGE`, which serves that world alone and refuses one that does not match. Applies to platform spec 0.77. |
| 0.8 | 2026-12-21 | Pablo: settings are named `PABLO_*`, the Cloud Run service is `pablo` and its secrets `pablo-*`; the development stack's Compose project, Postgres user and database are `pablo`. Applies to platform spec 0.78. |
| 0.9 | 2026-12-28 | `PABLO_VERDICT_MODEL`: the model that words a briefing's verdict, if not the default (platform spec 0.98). |
| 0.10 | 2026-12-28 | `PABLO_BRIEFING_MODEL`: the model that drafts how a role is briefed, if not the default (platform spec 0.99). |
| 0.11 | 2026-12-29 | `PABLO_READING_MODEL`: the model that reads an uploaded document into structure, if not the default (platform spec 0.104). |
