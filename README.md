# Tapestry

A company describes how its work fits together: the things it manages, what happens to them, who does what, and the rules. Tapestry turns that description into an ontology, and the ontology into a working, AI-native application: navigable, actionable and searchable, with AI that understands it. The company owns its model of the world and can change it safely as the business changes.

## How this repo works

The specs are the asset. The specs lead and the code follows.

| Spec | What it defines |
|---|---|
| [`spec/product.md`](spec/product.md) | Tapestry as a product: organizations, projects, gentle modeling, design system packs, model connections, the investor demo |
| [`spec/ai-native-platform-spec.md`](spec/ai-native-platform-spec.md) | The runtime pattern every project runs on: ontology, graph, context, intelligence gateway, agents and generated experience |
| [`spec/design-system.md`](spec/design-system.md) | How the generated experience is built from a design system's catalog; PatternFly is the default |
| [`spec/deployment.md`](spec/deployment.md) | How it runs as a service |
| [`spec/domain-life-sciences.md`](spec/domain-life-sciences.md) | The first template: a life sciences world model, from discovery to safety |

When the product falls short, close the gap in the spec first, then in the code.

## Layout

| Path | Purpose |
|---|---|
| `spec/` | The specs: product, platform, design system, deployment, and each template's domain spec. Versioned and kept. |
| `packages/platform` | The platform, carried in whole from the life sciences reference: gateway, ontology engine, web app, the PatternFly catalog and the life sciences template. It is split into `packages/core`, `apps/`, `packs/`, `templates/` and `adapters/` one package at a time (product spec section 7). |
| `compose.yaml` | The development stack: Postgres, the gateway and the web app. |
| `.devcontainer/` | The dev container, for VS Code or GitHub Codespaces. |
| `Dockerfile`, `deploy/` | The container image and its Cloud Run deployment (spec/deployment.md). |

## Run it

With Docker, the whole stack, nothing else to install:

```bash
docker compose up
```

Then open http://localhost:5173 and choose a person to act as from Profile. To connect Claude, set `LSH_ANTHROPIC_API_KEY` in your shell before `docker compose up`.

Without Docker, on Node 22 or later:

```bash
npm install
npm run dev        # the web app, with the gateway running inside the page on the seed graph (nothing saved)
npm run gateway    # the gateway on its own: HTTP at /api, MCP at /mcp
npm test           # unit and accessibility tests
npm run test:e2e   # browser tests at phone, tablet and desktop widths
npm run typecheck
```

The gateway runs in development mode here, which takes the person from request headers: never expose it to the internet. Deploying for others is in [`deploy/README.md`](deploy/README.md).
