# PRD: Tapestry Studio

The frame (`tapestry-studio.md`) and the shape, assembled for kickoff. Time is fixed and scope is variable. Stage 1 shaped December 15, 2026, and built. Stage 2 shaped December 19, 2026 (section Stage 2 shape).

## Frame

**The problem.** Teams design applications action first, as bespoke screens and flows that cannot be recombined or served on another channel. AI works well only where a domain is explicit, as objects, relationships, states and the actions that move them, so organizations without such a system will be left behind in the AI-native era. Cheap AI prototyping by product managers, designers and engineers makes more one-offs, faster.

**The job.** When I am responsible for a coherent product, and teams are building parts of it, I want a systematic way to define our world as objects, relationships and journeys, and to curate the methods that set us apart, so the work breaks into modular pieces that AI can compose and act on, on every channel.

**Who is struggling.** A design or product leader responsible for an application's coherence, in an organization ready to move into the AI-native era.

**What is at stake.** Being left behind. The alternative is bolting AI onto legacy applications, which works for a while and does not compound. What it is worth is unknown.

**Appetite.** Staged, confirmed by Paul: about 2 weeks, about 6 weeks, about a quarter, with a checkpoint after each. The team is Paul with coding-agent sessions. This PRD shapes stage 1 and stage 2 in detail and names stage 3.

**Boundaries.** In: defining a world from words with a guide, the Studio as a generated application, PatternFly as the default design system, curating methods, more than one channel, onboarding, and a real backend. Out: sharing across organizations, legacy systems, authoring a design system, billing, a marketplace and enterprise sign-on.

**Boundary moved for stage 2 (Paul, December 18, 2026).** Refining a design *grammar* is in: brand, typeface, corner radius, density and surfaces, as token overrides on PatternFly's components. Authoring a component library, or choosing components per project, stays out. Third-party components, such as a data grid or a Gantt chart styled to match, are a named later stage.

**Success signals for stage 1.** A designer and a product manager who are not ontologists each describe a world in words and, within one sitting, use a working generated application for it, without seeing RDF. The Studio has no hand-built screens, and a test says so.

## Shape

### How it works

**The Studio is a world of its own.** A new template, `templates/studio`, with its own domain spec, `spec/domain-studio.md`. Its Studio domain holds Project and World model as object types and a Modeler role. Studio Home, the project list and every object panel are generated from it, as life sciences' are. The test that the Studio has no hand-built screens is the same check life sciences passes: every view comes from the ontology.

**A project starts with a world model.** A Modeler creates a Project. Its World model is created with it, in the state *not yet described*. A world model holds versions; its states are *not yet described*, *drafted* and *accepted*.

**The guide is a method on the world model.** Shape the world model runs in a new, domain-free interaction archetype, **Talk it through**, the ninth: it applies when a method's skill gathers what it needs by asking questions. A modeling skill serves the method. Its instructions carry the OOUX and ontology know-how and ask one question at a time, in order: the things managed, how they relate, what happens to them, who does what, and the rules. The person answers in words. The conversation is kept on the method's draft on the server, which the platform already provides per object and method, so a break, a reload or setting the method aside loses nothing. A new model interface in core asks for the next question, or says the skill has enough; the Claude adapter implements it. With no model connected, the method is not offered and says why, as drafting methods already do.

**The skill proposes a structured world description, never ontology files.** When it has enough, the skill gives its proposal in a fixed form the gateway checks like any proposal: types with their properties, relationships, states, methods that move objects between states with their preconditions, create and edit, roles and what each may do, and a few example objects. Each part cites the sentence it came from. A compiler in core turns the description into ontology files and a seed graph in the platform vocabulary. The engine loads them as it loads a template. If the compiler or the engine finds problems, the skill is given the reasons and tries again, a bounded number of times, before the person sees anything; if it still fails, the person sees the reasons rather than a broken preview.

**What a drafted world may contain in stage 1:** types, properties and relationships; states and methods that move objects between them, with preconditions; create and edit; plain roles with permissions on their types and methods, without variants; and example objects. Signatures, background runs, measures, skills and the customer's own methods are not drafted in stage 1.

**The person reviews and accepts.** Talk it through hands over to Review a draft: the person reads the draft part by part, each with its sources, and accepts or discards it. Accepting adds a new version and moves the world model to *drafted*.

**Preview runs the version.** The server builds the version's world in memory from its compiled files and serves it at its own address; the same generated application opens on it, and the persona switcher acts as each role, as it does in development. Changes made while previewing are lost when the server restarts.

**Refining runs the guide again.** Shape the world model, run on a world model that has a version, starts from the current version. Review a draft shows what changed from it.

**Two platform changes make a drafted world possible.**

- **The identifier moves into the platform vocabulary.** About fifteen queries in `packages/core/src/gateway/gateway.ts`, and the ontology engine, find objects by `ls:identifier`. It becomes a platform property; life sciences moves to it; short names in the HTTP and MCP transports resolve against each world's own namespace, not life sciences'. The life sciences seed changes, so existing local journals no longer match it and start fresh once. They hold synthetic data only.
- **The server runs more than one world.** Today `apps/server/main.ts` starts one gateway on one template and journal. It will run the Studio, journaled, and a preview gateway for each version asked for, built in memory from text, as `withTemplate` in `packages/core/src/gateway/node.ts` already builds one from files. The app takes its gateway's address from the world it is showing.

**Spec first.** Before the build: `spec/domain-studio.md`; the platform spec for Talk it through, the identifier and many worlds; the design system spec for Talk it through's pattern, from PatternFly; and the product spec for the Studio as a generated application.

**Tests.** Unit tests for the compiler, the identifier move and many worlds; fake model interfaces for the guide, as for every model-backed feature, and one recorded run against Claude; browser tests for the journey from a new project to a preview, and for Talk it through surviving a reload.

**An evaluation set measures the guide.** Two sessions say whether people liked it, not whether the model was good. The likely failure is a plausible but shallow model, everything an item with a status. So before the guide is built, a small set of reference worlds is written: life sciences, an insurance claims process and a hiring pipeline, each as a description in a person's words and a reference model of what a good modeler would draw from it. Each change to the guide's skill or compiler runs against the set and is scored on the types, relationships, states and methods it finds, missed and invented. The set lives in the repository beside the Studio template and grows as sessions find new kinds of world.

All technical claims here were checked against the code only; no second engineer has reviewed them.

### How it lands

**Stage 1, about 2 weeks** (shaped above): describe a world in words with the guide and use it as a generated application. Ends with sessions with a designer and a product manager.

**Stage 2, about 6 weeks** (shaped below, December 19, 2026): domain models combined into world models, design system variations, projects that refer to both, drafting from a document, and Publish. It replaced the stage 2 first sketched here, by Paul's decision on December 18: curating methods and apps is curating *for* a world model, so the world model takes its final form first.

**Stage 3, sketched, at lower resolution; not decided:** curating a project's methods, skills, tools, agents and MCP apps as objects in the Studio, with a curated method moving a real object in a previewed world and the same object served in a Claude chat, and whether to emit A2UI's own format for other channels.

**Adversarial review at each checkpoint.** At the end of each stage, before Paul decides whether to go on, models from other families than the one that built it review the work, each with a role and a target: a security attacker on the gateway, a sceptical ontologist on the compiler and the vocabulary, a UX critic on the generated views of a drafted world, and an investor on the PR/FAQ. Each finding must come with evidence, a failing test, a reproduction or a quoted line of the spec, and is triaged against the frame. Reviewers work on a copy, with no secrets and no write access. At the stage 2 checkpoint, a person with depth in ontologies and one in security each review it too, because models agreeing is not independent confirmation.

**Then, about a quarter** (named only): organizations, sign-up and onboarding, each author connecting their own GitHub, hosting, draft and live environments with structure change sets, and tenant isolation. Third-party components, styled from a variation's tokens, are a later stage of their own.

### What can go

Stage 1 (built) failed without: the identifier move, many worlds, the compiler, Talk it through, the modeling skill, the Studio template, Preview and the evaluation set. The evaluation set takes time from the 2 weeks; if it runs hot, the list below absorbs it. If it runs hot, these go first, in this order, as Paul agreed:

1. Showing what changed between versions: a refinement gives a new version to review whole.
2. The sentence each part came from: the draft is reviewed without citations.
3. More than one version: refining replaces the draft.

### No-gos

For stage 1. Stage 2's are in its own section.

- Curating methods and skills, a second channel, MCP apps and A2UI output: now stage 3.
- Sign-up, onboarding, organizations, hosting, and draft and live environments: stage 3.
- Growing a model through structure change sets: stage 3, when changes must not break live objects.
- Signatures, background runs, measures and skills in a drafted world.
- The guide without a connected model: a questionnaire cannot honestly turn free text into a model.
- Keeping changes made in a preview.
- Legacy systems, sharing across organizations, authoring a design system, billing and a marketplace.

## Stage 2 shape

Shaped with Paul on December 18 and 19, 2026. Technical claims were checked against the code only, as for stage 1.

### The objects

The Studio holds four kinds of thing, each standing on its own, listed in the flat, alphabetical sidebar (platform spec 0.67): Design System Variations, Domain Models, Projects and World Models.

- **Domain model.** One area of work, described only in its own terms: its types, properties, states, relationships, methods, roles and examples. It refers to nothing outside itself, so it can be reused in any world. It has versions, as a world model has in stage 1, and can be previewed on its own.
- **World model.** A choice of domain models, each at a fixed version, and its own part: everything that spans them. It has versions.
- **Design system variation.** A named set of token overrides on PatternFly. Small edits apply as they are saved; before a major update the designer keeps the current look as a named **design system version**, which is never edited.
- **Project.** A name, a sentence, one world model at a fixed version and one variation, current or one of its design system versions. It is what is previewed and published. Several projects may share a world model or a variation.

Stage 1's Project-contains-World-model is replaced. Stage 1's data is seed and local journals only: each existing world model version becomes a domain model version and a world model that uses it alone; old journals are moved aside once, as before.

### How a world model is made

1. **Domain models are shaped first.** Shape the domain model is stage 1's method, scoped to one area.
2. **A world model starts by choosing domain models,** each at its current accepted version.
3. **Shape the joins** drafts the world model's own part, which may hold anything that touches more than one domain model and nothing else: links between their things (an adverse event becomes a safety case), declarations that two things are the same (clinical's Patient is safety's Patient), methods whose effects cross domains (Report to safety, Open quality event in life sciences), roles that work in more than one, a domain model's role widened into another (the Quality Lead also works in safety), renames, and any rule or measure that reads two. Its own part is written in the world description's form (platform spec 3.1, From a description) and may name only the things of the domain models it uses.
4. **Combining** compiles the domain models and the joins into one world under one namespace, from the world model's name, and checks it exactly as any compiled description is checked. So nothing new is needed to prove a combined world sound.

**Names.** Things declared the same become one term. Things not declared the same that would make the same term are refused, naming both; the world model settles each by declaring them the same or renaming one in this world ("Safety Case"). Identifier prefixes are settled the same way. A domain model is never changed by a world that uses it.

**Things declared the same** merge where they agree and are refused where they conflict. Properties combine by name, and one name must be one kind. State dimensions combine by name, and two dimensions with one name must have the same values in the same order; differently named dimensions both come along. Methods, relationships and roles' reach come along from both. If prefixes differ, the world model picks one. Every refusal names both parts, and is settled only in the world model: rename a property or dimension, or leave one out.

**Versions are taken only when chosen.** A world model stays on the domain model versions it was combined with. When a newer accepted version exists, the world model shows it and what changed; *Take newer version* combines again into a new world model version, naming anything the change breaks, such as a link to a stage the new version removed. A project likewise stays on its world model version until *Move to newer version*. Nothing changes under an application in use.

### Three ways to start a draft

Shape the domain model and Shape the joins each open on a start page with three ways in:

1. **Write it out.** One large field for whatever the person has.
2. **Upload a spec.** A PDF of at most about 100 pages, sent as it is to the connected model, which reads it, tables included; nothing is parsed on the platform's side. The file is kept with the version as what it was drafted from.
3. **Help me describe it.** Stage 1's Talk it through.

Ways 1 and 2 draft in one go. The proposal is checked and compiled as any proposal is, retried at most three times, and reviewed part by part, each part citing the sentence or page it came from. A document seldom says everything the form needs, so the draft fills each gap with a stated assumption marked *not in your document*, and the review shows those parts first. For each, the person accepts it, changes it in a sentence, or asks for help, which opens Talk it through on the gaps alone.

### Design system variations

**What a variation changes, and nothing else:**

- **Brand:** product name, logo and one brand color.
- **Typeface:** Inter or PatternFly's Red Hat faces, all bundled; nothing is loaded from a font service. Sizes and weights stay PatternFly's.
- **Corner radius:** sharp, PatternFly's default, or round, through PatternFly's radius tokens.
- **Density:** compact, default or roomy, through `--app-padding--scale` in `apps/app/src/app.css` (1.1 today).
- **Surfaces:** translucent, as today's `--app-glass` variables, or solid.

It is made with a form beside a live preview of sample screens, not a conversation. Only that preview sets values directly, while unsaved.

**The palette is derived from the one color.** Today Tapestry's and Medidata's ramps, 17 values per mode, were picked by hand (`packs/patternfly/catalog/tokens.json`) and their contrast checked by hand; no code derives or checks one. Stage 2 builds both. The chosen color is the brand default; the other steps come from fixed steps in lightness in OKLCH, keeping the hue, and dark mode has its own lighter set of the same hue. Every pair the design system spec names is checked for WCAG contrast. A color that fails is refused, and the nearest color of the same hue that passes is offered. Deriving from #D6006F and #007B5F is compared with today's ramps and the steps tuned until they come close; then Tapestry and Medidata become variations made this way.

### Publish

Tapestry publishes no application code. A project becomes a **world package**: its compiled world description and seed, its variation's generated CSS and logo, and a deployment file naming the runtime version it needs and the settings it expects, by name, never their values. One shared runtime, the gateway and the app, serves any package.

**Publish** generates the CSS, ahead of time rather than when the app opens, and commits the package to one GitHub repository the deployment is set up with, in the project's own folder, one commit per publish, linked from the project. The deployment holds that repository's credential as it holds the model's, never the page; for Paul's deployment it lives in the Mac's Keychain and `startup` passes it in. The author launches by running the runtime against the repository: `docker compose`, or a host such as Cloud Run (`deployment.md`). A project following its variation's current look takes the look as it is when published. Each author connecting their own GitHub waits for sign-in.

### The flow, walked

1. **Domain model:** Create → a start page → a draft from text or a PDF, or Talk it through → review, assumptions first → Accept → a new version, current → Preview alone.
2. **World model:** Create, choosing domain models → Shape the joins, from a start page → combining checked on every proposal, each refusal naming both sides → Accept. When a domain model has a newer version: Take newer version → combined again → anything broken settled in the joins.
3. **Variation:** Create → the form beside its live preview → Save. Keep this version, a design system version, before a major change.
4. **Project:** Create, with a world model version and a variation → Preview, the world in its variation → Move to newer version, when offered → Publish → the commit, linked.

### The proof

**Life sciences, restated in the Studio:** three domain models, Scientific Innovation, Clinical Development and Safety and Regulatory (Design and Plan became part of Clinical Development, domain spec 0.54), and a world model holding the joins: Report to safety, Open quality event, the things they share, and the roles that span domains. A check compares the combined world with today's hand-written ontology, part by part.

It is restated as far as the description form reaches. The form does not yet hold signatures, background runs, drafting, measures, skills, sensitive properties, variants or rules beyond preconditions, and holds at most 40 types; the limit applies per domain model, and a world model combines up to a fixed number of them. The comparison lists every part it cannot restate; that list is this stage's open-questions record of the form.

The evaluation set gains the joins: the life sciences restatement scored on the links, sameness, cross-domain methods and roles it finds, misses and invents.

### Spec first

Before the build: `spec/domain-studio.md` for the four objects, their versions, methods and lifecycles, the three ways in, and Publish; the platform spec for domain and world models, combining, drafting from a document, the world package and Publish; and the design system spec for variations, derivation and the contrast pairs, and for the start page and the variation form, from PatternFly.

### What can go

Stage 2 fails without: the four objects and their versions; combining in the compiler, with sameness, renames and refusals; drafting from text, with marked assumptions; the variation's brand with derivation and the contrast check; CSS generated at publish; Publish to the repository; and life sciences restated as proof. If it runs hot, these go first, in this order, as Paul agreed:

1. Talk it through for the joins: drafting from text and the review stay.
2. PDF upload: text stays.
3. Design system versions.
4. Take newer version and Move to newer version: pinning stays; moving waits.
5. Typeface, radius, density and surfaces: the brand stays.

### No-gos for stage 2

- Third-party components: a later stage, with the rule it will change (UI only from PatternFly, through the catalog).
- Per-component styling, colors beyond the brand color, spacing between sections, motion and icons.
- Authors connecting their own GitHub, hosting, sign-in, organizations, and draft and live environments.
- One conversation that splits a whole world into domain models.
- The description form's missing parts, which the proof lists rather than builds.
- Curating methods, skills, tools, agents and MCP apps: stage 3.
- A domain model naming anything outside itself.

## Open questions

- Can the guide take someone who thinks actions first to a world model they recognize? Stage 1's sessions answer it.
- How well the compiler's retry holds on a messy description is unknown until the recorded run.
- Hosting and sign-in for stage 3: Supabase is a candidate. Decided at the stage 2 checkpoint.
- Which parts of life sciences the description form cannot hold, and which of them the form should grow to hold: the stage 2 proof lists them.
- How many domain models a world model may combine: set in the spec from the life sciences restatement.
- How close fixed lightness steps come to the hand-picked Tapestry and Medidata ramps: found when derivation is tuned against them.

## Risks carried

- **Who owns Tapestry.** Paul's to settle outside this work, with someone who knows employment law, before any investor sees it.
- **Self-review.** The code and its tests were written by the model that checked them; adversarial review at each checkpoint answers it.
- **One domain so far.** Core and the generated views were refined against life sciences only. The first drafted worlds will surface more hidden dependencies, and show whether generated views hold up without hand-tuning.
- **Performance.** Every request runs many graph queries, and every world is held in memory. Fine for stage 1; a stage 3 risk.
- **Words become structure.** Descriptions and example data can carry prompt injection. The compiler stays an allowlist and never passes ontology text through; development mode never leaves one's own machine.
- **Young standards.** A2UI and MCP Apps are new and changing; the platform follows their models before their formats.
- **Spec size.** The platform spec is long enough to drift from the code unseen; it will need splitting or a summary layer.

## Shape Go

Reported against the criteria; the decision is Paul's.

- **No material unknowns in the interaction:** met for stage 1. The flow is walked from a new project to a preview and a refinement, with Talk it through and Review a draft at its centre.
- **No material unknowns in the technical approach:** every rabbit hole found is solved or cut, but the solutions are checked against the code only. There was no independent engineering review, by Paul's choice.
- **Stage 2 and stage 3 are sketched,** not shaped; Shape Go covers stage 1 only.

**Decision, December 15, 2026:** Paul gave Shape Go for stage 1. The build starts with the spec changes.

**Stage 2, December 19, 2026.** Reported against the criteria; the decision is Paul's.

- **No material unknowns in the interaction:** the flow is walked from a domain model to a published project, with the three ways in, the review of marked assumptions, the joins and the variation form.
- **No material unknowns in the technical approach:** every rabbit hole found was solved or cut: the joins beyond links, names clashing, things declared the same, versions, how a variation reaches the page, the palette, the publish credential, and how much of life sciences the form can hold. The solutions are checked against the code only; there has been no independent engineering review.
- **The appetite:** the shape is more than six weeks of work if nothing goes; Paul kept six weeks with the cut order above.
- **Stage 3 is sketched,** not shaped.

**Decision, December 19, 2026:** Paul gave Shape Go for stage 2. The build starts with the spec changes.
