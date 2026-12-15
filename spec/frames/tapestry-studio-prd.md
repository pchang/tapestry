# PRD: Tapestry Studio

The frame (`tapestry-studio.md`) and the shape, assembled for kickoff. Time is fixed and scope is variable. December 15, 2026.

## Frame

**The problem.** Teams design applications action first, as bespoke screens and flows that cannot be recombined or served on another channel. AI works well only where a domain is explicit, as objects, relationships, states and the actions that move them, so organizations without such a system will be left behind in the AI-native era. Cheap AI prototyping by product managers, designers and engineers makes more one-offs, faster.

**The job.** When I am responsible for a coherent product, and teams are building parts of it, I want a systematic way to define our world as objects, relationships and journeys, and to curate the methods that set us apart, so the work breaks into modular pieces that AI can compose and act on, on every channel.

**Who is struggling.** A design or product leader responsible for an application's coherence, in an organization ready to move into the AI-native era.

**What is at stake.** Being left behind. The alternative is bolting AI onto legacy applications, which works for a while and does not compound. What it is worth is unknown.

**Appetite.** Staged, confirmed by Paul: about 2 weeks, about 6 weeks, about a quarter, with a checkpoint after each. The team is Paul with coding-agent sessions. This PRD shapes stage 1 in detail and sketches stage 2.

**Boundaries.** In: defining a world from words with a guide, the Studio as a generated application, PatternFly as the default design system, curating methods, more than one channel, onboarding, and a real backend. Out: sharing across organizations, legacy systems, authoring a design system, billing, a marketplace and enterprise sign-on.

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

**Stage 2, about 6 weeks** (sketched, at lower resolution; not decided): curating a project's methods, skills, tools, agents and MCP apps, as objects in the Studio; a curated method moving a real object in a previewed world; the same object served in a Claude chat; and whether to emit A2UI's own format for other channels, given that the platform already follows A2UI's declarative model (platform spec 5.4). Stage 1's sessions may reorder it: if the guide does not work for people who think actions first, stage 2 becomes the guide again.

**Adversarial review at each checkpoint.** At the end of each stage, before Paul decides whether to go on, models from other families than the one that built it review the work, each with a role and a target: a security attacker on the gateway, a sceptical ontologist on the compiler and the vocabulary, a UX critic on the generated views of a drafted world, and an investor on the PR/FAQ. Each finding must come with evidence, a failing test, a reproduction or a quoted line of the spec, and is triaged against the frame. Reviewers work on a copy, with no secrets and no write access. At the stage 2 checkpoint, a person with depth in ontologies and one in security each review it too, because models agreeing is not independent confirmation.

**Stage 3, about a quarter** (named only): organizations, sign-up and onboarding, hosting, draft and live environments with structure change sets, and tenant isolation.

### What can go

Stage 1 fails without: the identifier move, many worlds, the compiler, Talk it through, the modeling skill, the Studio template, Preview and the evaluation set. The evaluation set takes time from the 2 weeks; if it runs hot, the list below absorbs it. If it runs hot, these go first, in this order, as Paul agreed:

1. Showing what changed between versions: a refinement gives a new version to review whole.
2. The sentence each part came from: the draft is reviewed without citations.
3. More than one version: refining replaces the draft.

### No-gos

- Curating methods and skills, a second channel, MCP apps and A2UI output: stage 2.
- Sign-up, onboarding, organizations, hosting, and draft and live environments: stage 3.
- Growing a model through structure change sets: stage 3, when changes must not break live objects.
- Signatures, background runs, measures and skills in a drafted world.
- The guide without a connected model: a questionnaire cannot honestly turn free text into a model.
- Keeping changes made in a preview.
- Legacy systems, sharing across organizations, authoring a design system, billing and a marketplace.

## Open questions

- Can the guide take someone who thinks actions first to a world model they recognize? Stage 1's sessions answer it.
- How well the compiler's retry holds on a messy description is unknown until the recorded run.
- Hosting and sign-in for stage 3: Supabase is a candidate. Decided at the stage 2 checkpoint.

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
