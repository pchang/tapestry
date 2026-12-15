# PR/FAQ: Tapestry Studio

Written before the thing exists, to test the bet in `tapestry-studio.md` against a claim that could be wrong. Present tense, as though it has shipped at the end of stage 2 (about 6 weeks). December 15, 2026.

---

## Describe your world once. Every new agent, method and channel plugs in, and nobody designs a screen for it.

**For design and product leaders whose organization is asking what AI-native should mean for its product, while their teams are already prototyping pieces of it with AI.**

Tapestry lets a team describe its world once, as the things it manages, how they relate and the journeys that move them toward their goals, and then build everything on that description. A new agent, a new method or a new channel is added to the model, not designed as screens. The same object, in the same state with the same actions, shows up in the team's application and inside a Claude chat. It replaces the habit of designing each need as a bespoke set of screens, and the coming habit of bolting AI onto the application a company already has.

**The problem.** Teams design applications action first: a task, then a flow, then screens. Each one is a finished composition that cannot be recombined, and it ages as soon as it ships. Now that anyone can prototype with AI, product managers, designers and engineers each produce more of these one-offs, faster. Meanwhile AI works well only where a domain is explicit: named objects, their states and relationships, and the actions that move them. Organizations whose knowledge lives in screens and code cannot give their agents anything to act on, and they fall behind.

**What changes for them.** A leader's team describes its world in words, with a guide that asks the questions an object-oriented designer would and drafts the model. Within one sitting they are using a working application built from it. From then on they curate what is theirs, the skills, agents, tools and MCP apps that carry their own way of working, and the proven patterns handle the rest. When they add a channel or an agent, they add it to the model, and it works.

**What a customer would have to be able to say** *(unsourced: no customer has used it; this is what the bet needs to hear)*: "We added a Claude chat channel and our own review method, and nobody designed a screen for either. The study looked the same, with the same actions, in both places."

**What it does not do.** It does not connect to or migrate existing systems; a world model starts beside them. It does not share objects across organizations. It does not build a design system; it uses PatternFly or one you attach. It is not yet a product you can buy: no organizations, billing or enterprise sign-on.

---

## External FAQ

**What do we have to change to use it?**
How you start. Instead of screens and flows, your team describes the things it manages, what happens to them and who does what, in words, with a guide asking the questions. Designers keep designing, but what they design is objects and methods, not one-off screens. *(Observed: one colleague pushed back on how problems are approached this way.)*

**Do we need to know ontologies or OOUX?**
No. The guide applies them for you, and you never see RDF. You need someone who knows how the work actually goes. *(Anticipated. Stage 1's sessions test it.)*

**Where does our own way of working go?**
Into methods you curate: skills, agents, tools and MCP apps that carry what sets you apart. Everything else uses proven patterns. *(Anticipated.)*

**What happens to the applications we have today?**
Nothing, in this release. Tapestry does not connect to or migrate existing systems. *(Anticipated.)*

**Can we use our own design system and AI model?**
PatternFly and Claude work on day one. Attaching your own design system or connecting another model is planned; you choose, you do not build. *(Anticipated.)*

**What does it cost, and when can we have it?**
Not known. Pricing has not been decided. *(Anticipated.)*

## Internal FAQ

**People design actions first. Are we selling a change of mindset, not a tool?**
Yes. The method is the product, and most of the market does not think this way yet. The one colleague who has seen it pushed back on exactly this. Adoption depends on changing how designers and product managers approach problems, which is slow and hard to sell. *(Observed: one colleague. The scale is assumed.)*

**We have seen this before: model-driven development, low-code, and Palantir's Ontology, which is objects first for AI too. Why is this different?**
Model-driven and low-code tools generated forms over data, and the result looked generic. Palantir builds an ontology over a company's data for analysts and operations. Tapestry's difference is interaction patterns designed for AI and for many channels, led by design. Whether buyers see that difference is unproven. *(Assumed. The attack most likely to land with an investor.)*

**Why us?**
A design leader who has built a working ecosystem this way, in a regulated domain. Against that, a team of one person with coding agents, facing companies with sales forces. *(Observed; a fact.)*

**What is the evidence?**
One domain, life sciences, built by the person who invented the method. Nobody else has yet built a world model in Tapestry. *(Observed. Thin.)*

**If it cannot connect to what they already have, will anyone use it for real work?**
Maybe not. A model beside legacy systems is a sandbox until it connects to them, and connecting is out of scope. Early users may treat Tapestry as a design tool rather than their platform. *(Assumed. The answer we would least like in writing.)*

**Who will dislike it?**
Designers whose craft is composing screens, who may read "the AI composes the interface" as a threat; engineers wary of generated interfaces. *(Assumed.)*

**What are we not doing while we do this?**
Deepening life sciences. Paul's time is the constraint. *(A fact.)*

**What obligations come with it?**
None in stages 1 and 2, which use synthetic data on one machine. Regulated customers bring the life sciences thread's controls at stage 3, when real data arrives. *(Inferred; nobody has confirmed a customer's obligations.)*

**What would make us stop?**
If, at the 2-week checkpoint, neither the designer nor the product manager reaches a world model they recognize as theirs. The claim has nothing under it without that. *(Agreed in the frame.)*

## Appetite check

The claim as first drafted said every channel. Stage 2's 6 weeks prove one more channel, a Claude chat, beside the application, so the announcement promised more than the appetite buys. The claim shrank to what stage 2 proves: a new agent, a new method, and a Claude chat, with the same object and actions in both places. Paul asked for the recommendation to be followed; he can reverse it.

What the claim depends on, which shaping must not break:

1. A world model described in words is good enough to build on (stage 1).
2. The proven patterns cover most of the work, so curated methods are the exception (observed in one domain).
3. A curated method can bring its own interface, an MCP app, without breaking the shared model (stage 2; nothing like it exists yet).
4. A channel is served from the model, not built for itself (stage 2; outside agents already reach the life sciences model through MCP, but there is no chat channel yet).

An outside agent acting with no custom integration is already true of the platform today, so "a new agent" in the headline is not a new promise.

## Open questions

- Can guided modeling take someone who thinks actions first to a world model they recognize? Stage 1's sessions with a designer and a product manager.
- Do buyers see the difference from low-code and from Palantir's Ontology? A few conversations with leaders, before stage 3.
- Is Tapestry a design tool or a platform for early users, given no connection to existing systems?
- Price and who pays: unknown.
