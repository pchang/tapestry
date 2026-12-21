# Product Spec: Pablo

Version 0.9. December 21, 2026. Builds on: Ontology-Driven AI Platform Prompt Specification v0.78 (`spec/ai-native-platform-spec.md`).

The platform spec describes how one ontology becomes a working, AI-native application: object types, methods, roles and journeys, all generated from the ontology, never hand-coded. The life sciences thread proved it on real work.

This spec turns that pattern into a product that many companies use. Each company describes its own world, in words first. The product helps turn that description into an ontology. It then runs the same generated application on it, with the company's own design system and AI model if it brings them. The platform spec stays the runtime contract. This spec adds everything around it.

The product is **Pablo**: a company's world model, woven from its objects, their states and the work that moves them, and the application that follows from it.

---

## 1. The Promise

A company describes how its work fits together: the things it manages, what happens to them, who does what, and the rules. It gets a working application where those things are navigable, actionable and searchable, with AI that understands them. It owns its model of the world and can change it safely as the business changes.

- **Described, not coded.** The ontology, methods, roles and journeys are data. A new kind of work needs a new description, not new screens.
- **Gentle modeling.** People start from words, examples and templates, not from RDF. AI drafts the structure; people review it as change sets; nothing applies without approval (platform spec 3.7).
- **Out of the box, or your own.** Proven patterns, a default design system and a default model work on day one. A company can attach its own design system and connect its own model.
- **Safe to run real work.** Tenants are isolated. Every change is attributable and audited. Regulated customers get the controls the life sciences thread already needs.

### Who it is for

Pablo is domain-agnostic. It is aimed at companies that manage complexity: many kinds of objects, linked to each other, moving through states, worked on by many roles under rules, often regulated. It works for projects of any size, but for a basic application, such as a single list with a form, it may be more than the job needs. Templates, starting with life sciences, show what a mature world model looks like.

## 2. Who Uses It

| Role | What they do |
|---|---|
| **Organization admin** | Sets up the organization: members, sign-in, billing, connected models and design systems |
| **Modeler** | Describes the company's world and shapes the ontology with AI's help; the Structure Steward of platform spec 3.7, with authoring added |
| **Designer** | Chooses or attaches the design system, and checks the generated application against it |
| **Builder** | Connects systems of record and outside agents, and adds skills and methods the patterns lack |
| **End user** | Does the work in the generated application, in one of the project's roles |

One person may hold several of these roles, as in a small company.

## 3. Concepts

- **Organization.** A customer: its members, its sign-in (its own identity provider), its connected models and design systems, and its billing. The unit of tenancy. Nothing crosses between organizations, except the shapes of role variants an organization chooses to share, which hold no data (Members and access).
- **Project.** One world model and its application: an ontology, a graph, a context layer, a design system choice, a model choice, roles and members. An organization has many projects, such as one per business unit or one per product line.
- **Environment.** Each project has a **draft** and a **live** environment. Modelers change the draft; change sets move tested changes to live. A sandbox can be copied from live for trials and demos.
- **Template.** A starting point for a project: a domain pack with ontology, seed graph, roles, skills and journeys. Life sciences is the first. Templates are versioned, and a project records the version it started from.
- **Pattern.** A domain-free behavior the platform implements once for every domain: navigation, To do, Home, the object panel, the interaction archetypes, set methods, skills, measures and observations, outside agents. Customers use patterns; they do not code them.
- **Design system pack.** A catalog of components, tokens and patterns the renderer validates every view against (design system spec). PatternFly is the default. A customer pack maps the catalog contract to its own components.
- **Model connection.** An AI model reached through an adapter for each job: drafting, search, ask, skills, and ontology authoring. Claude is the default. A customer may connect its own account, another provider, or a model it hosts. The gateway's model interfaces already isolate this (platform spec 3.4).

### Members and access

Who may sign in is the product's concern; what they may do in a project is the project's, in the platform spec's layers (platform spec 3.3).

- **Account.** A person signs in through their organization's identity provider (OpenID Connect). An account belongs to one organization; a person who works for two has two.
- **Membership.** An organization admin invites a member, by email or through a group in the identity provider, and gives them product roles (section 2). Removing a member ends all their access, in every project, at once.
- **Project membership.** A member joins a project as a person in its graph, and holds some of the project's roles, each as the canonical role or one of its variants. Who a person is in a project is always that link: an account never acts as anyone else, except in a demo deployment with synthetic data, or in development on one's own machine.
- **Who manages access.** Organization admins manage members and their product roles. In each project, the role the project names to manage access manages who holds which role, the variants and the assignments. In a small company one person may do both.
- **Roles come from the template.** A project's canonical roles are its template's, as changed by its own change sets. Its variants are its own, and projects started from the same template can compare theirs.
- **Learning within an organization.** Admins see each role's holders by variant, and suggestions: a variant most holders share could be a named role or the new default; a variant held by one person deserves a look. Nothing changes until a person accepts.
- **Learning across organizations.** The one thing that leaves an organization, and only by its choice:
  - **What is shared.** Only a variant's shape: the canonical role, the template and its version, and the permissions added and removed, in the template's terms. Never people, accounts, names, objects, values, counts from one organization, or which organization it was.
  - **Its own terms stay private.** A permission on a type, property or method the organization added itself is shared only as "a custom type", "a custom property" or "a custom method".
  - **Consent.** Sharing is off until an organization admin turns it on, and can be turned off at any time. Aggregates made after that leave the organization out.
  - **Safety in numbers.** A shape is reported only when enough organizations share it that none can be picked out, and never fewer than five. Organizations are counted under keys the aggregate never reveals.
  - **What it is for.** Suggestions to a template's maintainers, who change its defaults only through a change set; and to organizations using the template, such as "most organizations give this role this method". A suggestion is never applied without a person accepting it.

## 4. Gentle Modeling

The hardest part for a customer is the first ontology. The product makes it a conversation, not a modeling exercise.

1. **Describe.** The modeler talks it through with a guide that asks what an object-oriented designer would, one question at a time: the things the team manages, how they relate, what happens to them, who does what and the rules (platform spec 5.4, Talk it through; `spec/domain-studio.md`, The Guide). Pasting a process document or a few example records is a way to answer.
2. **Draft.** The guide proposes a world description: object types, states, relationships, methods and roles, compiled into an ontology (platform spec 3.1, From a description). It explains each part in the company's own words and cites the sentence it came from.
3. **See it working.** The draft runs at once, as a preview world (platform spec 3.4, Many worlds) in the same generated application with a few generated example objects, so the modeler judges it by using it, not by reading a diagram.
4. **Refine.** The modeler changes the draft in words ("a claim can be reopened after it is closed"), or directly, field by field. Every change is a change set with its impact shown.
5. **Approve and go live.** The owners approve. The change set is applied to live as a new ontology version.

Templates shorten step 1: start from life sciences, then describe what is different.

## 5. Architecture

- **Control plane.** Organizations, accounts, members, projects, environments, templates, packs, model connections, keys and billing, in **Postgres**. It also holds each project's **journal**, durably, which closes the open item of the deployment spec's section 5, The journal.
- **Data plane.** Each project environment's ontology and graph in **Oxigraph**, loaded from its journal. A project's people, the roles they hold, variants and assignments are objects in its graph, so they are journaled and audited like any other. RDF and SHACL stay the model's language. The gateway serves one project environment per request, chosen by the signed-in member and the URL.
- **One gateway, many tenants.** Every request names its organization, project and environment. The gateway checks the member's access, then applies the project's own roles, scope and policy (platform spec 3.3 and 3.4). Tenant isolation is tested on every release.
- **The Studio is generated too.** The Studio is a world of its own, with an ontology, a seed and roles (`spec/domain-studio.md`), run by the same platform and drawn by the same generated application as every customer's world. It has no hand-built screens: a project, its world model and its versions are objects, and shaping a world is a method. What Pablo asks of its customers, it does itself.
- **Secrets.** Model keys and identity provider secrets live in a secret manager, never in Postgres or the repository.
- **Stack.** TypeScript end to end. Node for the gateway, React for the web apps. Postgres and Oxigraph. Containers, deployable to any cloud; Google Cloud Run first, as the deployment spec says.

## 6. The Investor Demo (minimum viable product)

What the first release must show, end to end, in about ten minutes:

1. Sign in to an organization and create a project.
2. Start from words: paste a short description of a business, such as an insurance claims process, and see a drafted ontology with its reasons.
3. Open the preview application and use it: navigation, To do, an object panel, a method run.
4. Refine in words, see the impact, approve, and go live.
5. Switch the design system to a second pack and see the same application in it.
6. Switch the model, from Claude to a second connection, and ask the same question.
7. Open the life sciences template as the showcase of a mature world model.

Out of scope for this release: billing, a marketplace of templates and packs, single sign-on beyond OpenID Connect, data residency, and migrating customer data in.

## 7. Development Environment

- **One repository, a monorepo** of npm workspaces. Its target layout, each depending only on those above it:
  - `packages/core`: the platform vocabulary (`platform.ttl`), the ontology engine, and the gateway with its transports. Domain-free and provider-free.
  - `packs/`: design systems, PatternFly first. A pack holds its catalog (tokens, components, patterns, view schema), the validator every view passes, and the components that draw the catalog.
  - `templates/`: domain packs, life sciences first. A template holds its ontology, seed graph, datasets and examples; its domain spec stays in `spec/`.
  - `adapters/`: model connections, Claude first. An adapter implements the gateway's model interfaces for one provider.
  - `apps/server`: the deployable service. It brings together core, the adapters a deployment connects and the templates it serves.
  - `apps/app`: the web app. It renders through a pack, draws whichever world it is pointed at, the Studio's or a customer's, and can run the gateway inside the page for previews. There is no separate Studio app: the Studio is `templates/studio`.

  It started with the platform carried in whole, as `packages/platform`, and was split into that layout one package at a time, each split keeping the tests green. Core's own tests still run on the life sciences template, as a development dependency only, until a domain-free test template exists (section 9).
- **The specs lead,** at the root, in `spec/`: this spec, the platform spec, the design system spec, the deployment spec, and each template's domain spec.
- **One way to run it everywhere.** A dev container with Docker Compose (Postgres, gateway, Studio, app) for local work, and the same setup as the Claude Code cloud environment's setup script.
- **Continuous integration on GitHub Actions** for every pull request: type checks, unit tests, browser tests, and a tenant-isolation suite.
- **Spec first,** as now: the platform spec, the design system spec and this spec lead the code, each with a version log.
- **Secrets never in the repository.** Development uses local or test credentials; model keys come from the environment's secret store.

## 8. Quality

The platform spec's quality requirements (section 7) apply to every project. The product adds:

- **Tenant isolation.** No request can read or change another organization's data, proven by tests that try.
- **Upgrades never break a project.** A platform release runs every project's ontology and journeys in a test before it ships.
- **Auditable administration.** Changes to members, connections, packs and environments are journaled, like changes to objects.
- **Learning never identifies a customer.** What leaves an organization for learning across organizations is tested: only variant shapes, only with consent, custom terms generalized, and nothing reported below the minimum number of organizations.

## 9. Open Questions

The Studio's first stages are framed, tested as a PR/FAQ and shaped in `spec/frames/`: the frame, the PR/FAQ and the PRD.


- Is the product sold as a hosted service only, or also run in a customer's own cloud?
- How are templates versioned and upgraded in projects that started from an older version?
- Core is still tested on the life sciences template. Once the identifier is the platform's and short names are read in each world's namespace (platform spec 0.59), a domain-free test template, or the Studio's, can take its place.
- The reference trial model, a life sciences model, is code in core. Should a template be able to ship code for its models, or only declare them, with the platform implementing each kind of model once?
- Should sharing variant shapes always be a free choice, or may a plan include it, and should organizations that share see more, such as how their roles compare?
- How does a person who belongs to two organizations switch between them, if at all, without the two ever meeting?
- Which second model connection and second design system make the demo most convincing?
- How is usage measured for pricing: by project, by member, by AI usage, or a mix?

## 10. Version Log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-12 | First draft: the promise, roles, concepts, gentle modeling, architecture, investor demo, development environment, quality and open questions. |
| 0.2 | 2026-12-12 | Named Tapestry. The monorepo starts with the platform whole and splits into its target layout one package at a time. |
| 0.3 | 2026-12-12 | Who it is for: domain-agnostic, aimed at companies that manage complexity; any size of project, though more than a basic application needs. |
| 0.4 | 2026-12-12 | The monorepo's target layout in full: what each package holds and what it may depend on, with `apps/server` for the deployable service. Two open questions found while splitting: the identifier the engine borrows from life sciences, and domain-specific code in core. |
| 0.5 | 2026-12-12 | The split into the target layout is done: `packages/core`, `packs/patternfly`, `templates/life-sciences`, `adapters/anthropic`, `apps/server` and `apps/app`. Core's tests borrow the life sciences template until a domain-free test template exists. |
| 0.6 | 2026-12-12 | Members and access: accounts from the organization's identity provider, membership and invitations, project membership as a person in the graph holding roles or their variants, who manages access, and acting as another person only in demos and development. Learning from role variants within an organization, and across organizations by consent: only variant shapes, custom terms generalized, never fewer than five organizations, suggestions applied only by a person. The one exception to tenants never meeting. Builds on platform spec 0.47. |
| 0.7 | 2026-12-15 | The Studio is generated too: a world of its own (`spec/domain-studio.md`, `templates/studio`), drawn by the same app, with no hand-built screens; `apps/studio` leaves the layout. Gentle modeling describes through a guide that asks (Talk it through) and drafts a world description compiled into an ontology, previewed as a preview world. The identifier open question narrows: the identifier moves into the platform vocabulary (platform spec 0.59). Points to the frame, PR/FAQ and PRD in `spec/frames/`. Builds on platform spec 0.59. |
| 0.8 | 2026-12-21 | A reference follows the deployment spec's renumbering: The journal is its section 5, after Publishing and launching. |
| 0.9 | 2026-12-21 | The product is named Pablo. Builds on platform spec 0.78. |
