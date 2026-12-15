# Frame: Tapestry Studio

A frame says what we solve, not what we build. This one feeds `spec/product.md` (0.6) and the specs that follow it. December 15, 2026.

## Problem

Product teams design applications as bespoke wholes: screens, flows and features built from scratch for each need. There is no shared method for breaking a domain into its objects, their relationships, the journeys through them and the actions that move objects toward their goals. So the work does not decompose into small, simple pieces a team can tackle systematically, and what ships cannot be recombined, extended or served on another channel.

That was always a cost. AI makes it decisive. AI works well where a domain is explicit: objects with names, states and relationships, the actions that move them, and enough context to act on them. It works poorly on legacy systems, where that knowledge is locked in screens, code and people's heads. Organizations that never describe their world in this form will be left behind in the AI-native era. Their agents cannot act on their work, their products cannot follow people onto new channels, and every AI initiative becomes a custom integration against a system that was never designed for it.

At the same time, building has become cheap. Product managers, designers and engineers each make their own AI-built prototypes. Most designers were never taught to think in objects, and they get stuck when a product becomes complex. More people producing one-offs faster deepens the problem rather than solving it.

## The job

When I am responsible for a coherent product, and teams are building parts of it, I want a systematic way to define our world as objects, relationships and journeys, and to curate the bespoke methods that set us apart, so that the work breaks into modular, interchangeable pieces that AI can compose and act on, and our product keeps up as it grows, across every channel it is served on.

## Who is struggling

A design or product leader responsible for an application's overall coherence, in an organization ready to move into the AI-native era. Their teams, product managers, designers and engineers, are already prototyping with AI, and their organization is asking what "AI-native" should mean for its product.

The scale of the work changes who uses the tool. A single app may be one person's job; a whole ecosystem is a leader's. We start with the leader. How many such leaders there are, and at what company size the problem starts to hurt, is not known.

## What they do today

They rework. When pieces built separately disagree, or a screen-shaped design cannot stretch to a new need, the team redesigns and rebuilds. Rework feels like normal work, so nobody counts it as a cost.

At the organization level, the coming workaround is to bolt AI onto what exists: a chat assistant beside the legacy application, agents wired to its interfaces one by one. It needs no new way of thinking, no modeling and no change in how teams design. That is what is good enough about it, and why it is the real competition.

## What would make them switch, and what holds them back

- **The push:** pressure to become AI-native, and bolt-ons that do not compound. *(Inferred.)*
- **The pull:** a working ecosystem from a description in words, modular pieces a team can own, and the same objects on every channel. *(Assumed.)*
- **The anxiety:** learning to think in objects and ontologies; giving up screen-first design; trusting AI to compose the UX. *(Assumed.)*
- **The habit:** screens, flows and feature specs are how teams already plan, staff and review work. *(Assumed.)*

## Evidence

- **Observed:** as a design leader, Paul sees designers stall without object-oriented thinking, and product managers, designers and engineers each building their own prototypes.
- **Observed:** the life sciences ecosystem in this repository was defined this way and works: navigation, To do, Home, methods, skills and outside agents, all generated from an ontology. It took a person fluent in OOUX, a long series of specs and a coding agent, session after session. That is the effort Tapestry would replace.
- **Inferred:** AI works poorly on legacy systems, and the industry talks about agents and context without a clear picture of interaction patterns at scale.
- **Assumed:** leaders feel this sharply enough to change how their teams design, and would pay for it.

## Why now

Organizations are moving into an AI-native era, much as they once moved from paper to digital. Agents need domain objects they can find, understand and act on, with context, within a platform and, eventually, across platforms and organizations. Object-oriented modeling has always been the better way to model a world and build interfaces that feel natural; AI turns it from better into necessary.

## What it is worth

Unknown. No number exists yet. The closest evidence is the effort the life sciences ecosystem took by hand.

## What happens if we do nothing

Organizations bolt AI onto their legacy applications, and for a while that holds: it is quick, needs no new skills and shows progress. Its limit is that each bolt-on is another one-off. It does not compound, it cannot be served on a new channel without being built again, and it cannot share objects across platforms or organizations. The people and organizations that stay there are the ones left behind.

## Appetite (provisional)

Staged, with a checkpoint at the end of each stage where Paul decides whether to go on, change course or stop. Each stage is a budget: if its work does not fit, its scope shrinks, so every checkpoint has something finished to judge. The team is Paul with coding-agent sessions.

| Stage | Budget | What exists at its end |
|---|---|---|
| 1 | About 2 weeks | A person describes a world in words; a guided agent turns it into objects, relationships and journeys; it runs as a generated application. The Studio is itself a generated application. |
| 2 | About 6 weeks | The thesis end to end: curating a project's bespoke methods (skills, MCP tools, agents and MCP apps), and the same objects served on a second channel, such as an MCP app in a Claude chat. Roughly the investor demo of `spec/product.md` section 6. |
| 3 | About a quarter | A product early customers could use: organizations, members, projects with draft and live environments, and proven tenant isolation. |

## Boundaries

**In scope:**

- Defining a world from words, guided by an agent that applies OOUX and ontology know-how: objects, relationships, states, journeys and roles.
- The Studio as a generated application, on the same platform as the applications it makes.
- Choosing a project's design system, with PatternFly as the free, AI-readable default.
- Curating a project's bespoke methods: skills, MCP tools, agents and MCP apps.
- Serving the same objects and methods on more than one channel.
- Sign-up, onboarding and profile.
- A real backend from the start: the gateway, the graph and the journal, with Postgres for the control plane. No fictional or hard-coded data.

**Out of scope, for now:**

- Objects shared across organizations: the direction this builds toward, not what we solve first.
- Bringing in legacy systems and their data: approached later, once describing a world and getting an ecosystem is proven.
- Authoring a new design system: a project chooses or attaches one.
- Billing, a marketplace of templates, and enterprise sign-on.

## Success signals

| Stage | Signal | How it is checked |
|---|---|---|
| 1 | A designer and a product manager who are not ontologists each describe a world in words and, within one sitting, use a working generated application for it, without seeing RDF. | Watching each of them, once |
| 1 | The Studio has no hand-built screens. | A test |
| 2 | A method curated in the Studio, such as a skill or an MCP app, moves a real object through its states; the same object, in the same state with the same actions, appears in a Claude chat, and that channel needed no new screens. | Browser and MCP tests |
| 2 | A change to one object or method shows up everywhere it is served, with no redesign. | Browser tests |
| 3 | An outside agent acts on a project's objects through MCP with no custom integration. | A test with an example agent |

## Direction

Dogfood the platform: the Studio is a project of its own, with an ontology whose objects are the parts of an ecosystem, such as Project, World model, Design system, Harness, Skill and MCP app, each with states and methods, generated and run by the same platform as the applications it makes. A guided modeling agent works through the gateway like any other agent. Confidence is moderate to high on the technical side, since the life sciences thread already runs this way; it is lower on whether people who do not think in objects can be guided there, which is what stage 1's sessions test.

Google's A2UI is a candidate for how agents describe interfaces for default patterns, and for serving them across channels. How it relates to the design system catalog the renderer already validates every view against is for shaping to settle.

## Open questions

- Can a guided agent take a designer or a product manager who does not think in objects to a world model they recognize as theirs? Stage 1's sessions answer it.
- Where does A2UI fit beside the existing catalog and view contract: as the format, as a channel adapter, or not at all? Shaping.
- What is a harness, precisely, as objects: how skills, tools, agents and MCP apps relate, and which decides what in which situation? Shaping.
- How do leaders weigh this against bolting AI on? The switching forces above are mostly assumed; a few conversations with leaders who have tried bolt-ons would test them.
- Hosting and sign-in for stage 3: Supabase is a candidate, against Google Cloud's own Postgres and a separate sign-in service. Decided at the stage 2 checkpoint.
- What is it worth, and who pays? Unknown.

## What the PR/FAQ changed

`tapestry-studio-prfaq.md` tested the bet against a claim: describe your world once, and every new agent, method and channel plugs in, with no screen designed for it.

- **The claim shrank** to what stage 2 proves: a new agent, a new method and a Claude chat, not every channel. The appetite did not move.
- **The internal FAQ surfaced three risks the frame lacked.** The product is a change of mindset, from designing actions first to objects first, and the one colleague who has seen it pushed back on that. Buyers may read it as low-code or Palantir's Ontology again. Without a connection to existing systems, early users may treat it as a design tool rather than their platform.
- **Still unknown:** whether guided modeling works for people who think actions first, which stage 1 tests, and the price.

## Frame Go

Reported against the criteria; the decision is Paul's.

- **The problem and outcome are tight enough to shape:** met. The problem, the person, the stakes, a staged appetite, boundaries and observable signals are agreed.
- **A direction apparently worth shaping:** met, with named risks. The direction is concrete and technically grounded in a platform that already runs this way. The largest risks, guiding people who do not think in objects and where A2UI fits, are named as questions for stage 1 and for shaping.

**Decision, December 15, 2026:** Paul gave Frame Go, after the PR/FAQ. The work moves to shaping.
