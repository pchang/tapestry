# Ontology-Driven AI Platform: Prompt Specification

Version 0.75. December 20, 2026. Author: Paul Chang.

This is a living prompt. It drives the development of the platform. The spec leads and the code follows: every change starts here and is then built. When the platform falls short, the gap is closed in the spec first, then in the code. The spec is the asset.

This spec stays abstract on purpose. It defines the pattern, not a domain. Concrete domains are applied to it through domain specs.

---

## 1. The Prompt

You are building an AI platform for production use. The platform has no hardcoded screens, menus or workflows. Everything a person sees and does is derived from an underlying model: an ontology and a knowledge graph. Agents read that model. Agents act on it. Agents compose the interface a person needs, at the moment they need it.

Most of the effort goes into the model. The interface is a consequence of the model.

Build the platform so that a new domain can be added by supplying a new ontology and knowledge graph, with no new UI code.

---

## 2. Principles

1. **The ontology is the product.** Objects, relationships, states and methods are defined once. Navigation, search, actions and UI are all generated from them.
2. **Structure first, intelligence second.** Agents are only as good as the structures they act on. Rich structure lets agents handle edge cases without special code.
3. **Intent over interface.** People declare what they want. The platform works out how to get them there.
4. **Every object is addressable.** Anything a person can see, an agent can find, read and act on through the same contract.
5. **Context shapes everything.** Who the person is, what the business needs and what is happening now all change what the platform shows and suggests.
6. **Open by default.** The platform is interoperable inside and out. External agents and platforms connect through the same ontology.
7. **Predictable and accountable.** Every change is explainable, reversible where possible and logged.

---

## 3. Architecture

The platform is organized in layers. Each layer depends only on the layers below it.

### 3.1 Ontology Layer
Defines what exists in a domain.

- **Object types.** Each has an identity, properties and a lifecycle.
- **Relationships.** Typed links between objects.
- **Methods.** Operations an object supports. Each method declares what it needs, what must be true before it runs and what it changes.
- **State.** An object occupies a position in its own state space. That space can have any number of dimensions, defined by the domain. A method acts on an object by moving it from one position to another.

This follows an object-oriented paradigm. Objects carry their own properties and behaviors. The ontology is domain-agnostic in format. One schema describes any domain.

#### How the ontology is expressed

The ontology is written in **RDF 1.2 with SHACL**, in Turtle files under `ontology/`.

| Concept | Expressed as |
|---|---|
| Object type | An RDF class with a named SHACL node shape |
| Property | A named SHACL property shape |
| State dimension | A property whose values come from a SKOS concept scheme. The first is the type's lifecycle: its values, in order, are the main path an object travels. A value marked as an **exit** (`p:exit`), such as a refuted signal or a missed visit, ends the journey off the main path; where the domain is certain, it names the stage it leaves from (`p:exitFrom`) |
| Relationship | An RDF property whose shape names the target class. It also declares how it reads from the other end (its inverse label, such as "enrolled in" and "enrolls"), whether one end is part of the other (containment), and, where the domain is certain, that an object links to at most one object along it |
| Method | A resource in the platform vocabulary, with its inputs, precondition and effects |
| Precondition | A SHACL shape the object must conform to. Its messages explain a block |
| Effect | State changes and new objects, declared in the platform vocabulary and applied by the gateway in one transaction. A new object may take a property's value from one of the method's inputs (`p:setsFromInput`), such as the description a new version holds. A state change may leave out the objects the same commit creates (`p:exceptCreated`), so a new version is not superseded with the old. A link may replace one rather than add one (`p:replacingSameAlong`): the object's links to objects that share the new one's value along a relationship, such as an older version of the same domain model, are removed. A **recombination** (`p:Recombination`) creates a new version as a joins input would (Input), from the joins of the version the object holds now (`p:joinsFrom`) and the descriptions it links to now; when they do not combine, nothing more is done by it or the effects after it, the commit stands without them, and its result carries the reasons, so the person can settle them by shaping again. A new object may take the look of the object the method ran on (`p:copiesLook`, section 3.1, Looks), as a kept version does. An **unlink** (`p:Unlink`) removes the object's links along a relationship, such as letting go of a version it was held on |
| Drafting | A value a connected model drafts and a person accepts, declared with the property it fills, the model's instructions and the linked objects it may draw on (section 3.4, Generated drafts) |
| Identifier | Every object's stable reference for people and agents, such as SC-003: one platform property (`p:identifier`), the same in every domain, never a domain's own. Search, links, titles and agents find objects by it |
| Title | How a type names its objects for people: one or more templates over the object's properties, coded values and links, declared with the type. The first template whose values are all present is used, so new objects are titled without anyone naming them. A title may use only what no role or rule hides. A template names properties by prefix, the platform's or one the world's ontology declares (`sh:declare`), so a new world's titles need no code. The identifier stays the stable reference |
| Analysis | Background work the platform computes, such as a disproportionality analysis or a model run, declared in the platform vocabulary with its parameters (section 3.4, Background runs) |
| Input | What a method needs from the person, declared with its kind. A choice from a concept scheme may take **many values**, such as the measures to simulate; it is sent as its chosen values separated by spaces, and an input's shape may narrow the scheme. A world description (`p:WorldDescription`) is compiled and checked as a world; a **domain description** (`p:DomainDescription`) is one that names no areas, and is refused if it does. **Joins** (`p:Joins`) are a joined world's own name, label and purpose and its joins, as JSON with `world` and `joins`; the gateway completes them with the descriptions held by the objects the method's object links to along a relationship (`p:usesAlong`), as they are, checks the whole as a joined world (From a description, Domains described apart, and joined), and the input's value is the joined world description |
| Business rule | A resource in the platform vocabulary with its parameters, enforced by SHACL shapes or by the gateway |
| Role | A resource in the platform vocabulary naming the types it reaches (with any condition), the methods it may run on them, including Create and Edit, the sensitive properties it may see and any it may not, and the metrics it watches (section 3.3) |
| Variant | A canonical role and the permissions an organization adds to it or removes from it, identified by that difference (section 3.3) |
| Metric | A resource in the platform vocabulary: a count of a type's objects in given states, with its health thresholds (section 5.1, Home) |
| Change set | An object in the platform's Structure domain: named operations on the structure, with a lifecycle whose steps are methods, applied as a new version of the ontology (section 3.7) |
| Measure | A standard observation defined once for every study or case that takes it, such as blood pressure: its components, each a SHACL property shape with its datatype, unit and plausible range, mapped to external terminologies. Structure, governed by change sets (section 3.2, Measures and observations) |
| Skill | A resource in the platform vocabulary: the method it serves, what it proposes, its version, owner and approval, its instructions, and its reference procedure, if any. It is context, not ontology: written in the same notation, but declaring how an organization works, not what exists (section 3.3, Skills) |
| Terminology | SKOS concepts mapped to external vocabularies with `skos:exactMatch` or `skos:closeMatch` |

The platform vocabulary (`ontology/platform.ttl`) adds what SHACL does not describe: methods, inputs, effects, business rules and roles. It is domain-free.

Modeling rules:

- **SHACL is the contract.** Every class has a named node shape, and all data is validated against its shapes.
- **Named, not anonymous.** Shapes and other resources have URIs; no blank nodes, except RDF lists.
- **Progressive rigidity.** No closed shapes, and cardinality only where the domain is certain, so the model grows without breaking.
- **Logic in SHACL, not OWL.** SHACL Core and SPARQL constraints now; SHACL 1.2 Rules once tooling supports them.
- **Ground in terminologies.** Map to established vocabularies; mint new terms only when none fits. Every mapping is checked against its source.
- **Reuse W3C standards first:** RDF, RDFS, SKOS, SHACL, PROV-O, Time, DCAT, then Schema.org and Dublin Core, then industry standards.
- **Provenance.** Each commit is a named graph with PROV-O provenance. Statement-level provenance uses RDF 1.2 reifiers.
- **Additive evolution.** Each ontology carries a semantic version. Published terms keep their meaning; they are deprecated, never deleted, and point to their replacement.

#### From a description

An ontology can be written by hand, as a domain's files, or compiled from a **world description**: a structured account of a world that a person gives in words and a model, or a person, puts into a fixed form. It is how a new world starts without anyone writing Turtle.

- **What it holds.** Object types, each with its properties and an identifier prefix; relationships, with their inverse labels and containment; state dimensions and their values, in order, with exits; methods that move objects from one state to another, each with its inputs and the precondition it needs; which types may be created and edited; roles, each with the types it reaches and the methods it may run; and a few example objects. Each part may cite the sentence it came from.
- **What it does not hold, yet.** Signatures, background runs, drafting, measures, skills, rules beyond preconditions, sensitive properties and variants. A world that needs them is written by hand, or gains them later through change sets (section 3.7).
- **The form.** A description is one JSON document, and every name in it is words as a person reads them, never a term: the compiler makes each term from its words, so two parts of one kind that would make the same term are refused.
  - **The world:** its name in addresses (section 3.4, Many worlds), its label and a sentence on what it is. Its terms live under its own namespaces, `https://w3id.org/tapestry-platform/worlds/<name>#` for its types, properties and methods and `…/<name>/term#` for its coded values, so no two worlds' terms meet.
  - **Domains,** optional: the areas of work the world spans, each with a label and a sentence, such as discovery, clinical research, and safety and regulatory. They stay one world, one graph, so objects link across them (section 3.2). With domains, every type names the one it belongs to and every role the ones it works in, the first being the one it is mainly in, which decides its navigation (section 5.1). A type that is part of a type in another domain is listed in its own domain, for the roles that work there (`p:worksAcross`), so each domain shows what it works on. Without them, the world is one domain, named by its label, and every type and role is in it.
  - **Types,** each with a label, a plural, a sentence on what it is and an identifier prefix of two to five capital letters, which objects created later take too (`p:identifierPrefix`; a type without one takes its label's letters). Each property has a label and a kind, text, number, whole number or date, and may be a deadline. The first text property titles its objects.
  - **States,** on their type: each dimension has a label and its values in order, and is either a lifecycle, which starts at its first value and which only methods move, or classifying, chosen when an object is created. A lifecycle's value may be an exit.
  - **Relationships,** each from one type to another, with a label, an inverse label, whether an object has at most one, and whether it is part of the other (containment, section 5.1).
  - **Methods,** each on one type, with a label and a sentence: its inputs, each a label and a kind, every one of them needed to run it; the states it needs, as the values each dimension must be at; and the values it moves each dimension to. A method is a task, waiting on To do (section 5.1), when it moves a lifecycle forward along its main path from the values it needs; otherwise it is on demand.
  - **Roles,** each with a label and a sentence: the types it reaches, the methods it runs and the types it creates and edits. A role reaches every type it may act on.
  - **People and examples.** A few people, by name, each holding one or more roles, so the world can be acted in as each role; at least one per role. A few example objects of each type, each with its identifier (its type's prefix and a number), its properties, its states and its links to other examples by identifier.
  - **Sources.** Any part may cite the sentence it came from. Sources stay in the description, for review; they are never compiled.
  - **Bounded.** At most 12 domains, 40 types, 200 example objects and 20 people, and no text longer than 2,000 characters, so a description cannot be made to exhaust the gateway.
- **Compiled, never copied.** A compiler in the platform turns the description into Turtle in the platform vocabulary and a seed graph, by an allowlist: every term it writes is one the platform defines or the description names, checked as a name, and nothing in the description is passed through as Turtle. The result is loaded and validated like any ontology; a description that does not compile, or whose result does not validate, is refused with the reasons, each naming the part of the description it comes from.
- **The same world every time.** Compiling the same description gives the same ontology, so two versions of a description compare as their parts.
- **Checked like a world.** The compiled world is loaded after the platform vocabulary, its roles' grants are checked as any ontology's are (section 3.3), and every example is validated against every shape. A reason names the part it comes from by its kind and words, such as "Method Close claim: needs Status to be settled, which Status does not have".

**Domains described apart, and joined.** A description may cover one area of work on its own, and several such descriptions may be joined into one world, so an area is described once and reused in many worlds.

- **A domain description** is a description of one area: its types, properties, states, relationships, methods, roles, people and examples. It names nothing outside itself, so it is complete alone: it compiles as a world of one domain, and is previewed so.
- **A joined world** names the domain descriptions it uses, each fixed by the SHA-256 digest of its text, so a later change to one never reaches a world that has not taken it, and adds **joins**: a part in the same form that may name the things of the domain descriptions it uses and nothing else. The joins hold no types of their own, since every type belongs to an area. They hold:
  - **the same thing:** two types, each by its domain and label, that are one thing in this world, such as one area's Patient and another's;
  - **renames:** a type, property, state dimension or method of one domain, with the name it has in this world, such as Safety Case for an area's Case; the domain description is not changed;
  - **relationships** between types of different domains, such as an adverse event leading to a safety case;
  - **methods** whose effects reach a type of another domain, such as reporting an adverse event to safety, which creates a safety case;
  - **roles** that work in more than one domain, new or widening a domain's role into others, with the types they reach and the methods they run;
  - **the identifier prefix** of a type made by joining two whose prefixes differ;
  - **examples** linking across domains, by identifier, and people holding roles of more than one.
- **Combining** compiles a joined world as one world, under its own name and namespaces, with one domain for each domain description, labeled as it is. In order:
  1. Renames are applied.
  2. Types declared the same become one type, in the domain of the first named. Properties combine by name, and a name must be one kind in both. State dimensions combine by name, and a name must have the same values, in the same order, with the same exits; differently named dimensions are both kept. Their relationships, methods and the roles that reach them come along from both, and the type is also listed in the other domain for that domain's roles: the description names it there (`alsoIn`), and the compiler lets those roles work across it (`p:worksAcross`).
  3. The joins' relationships, methods, roles and examples are added.
  4. The whole is compiled and checked as any description is. Two parts that would make the same term are refused, as always, and the reason names both, each with its domain, such as "Type Case in Safety and Type Case in Claims make the same term: declare them the same or rename one".
  
  A conflict between things declared the same is refused the same way, naming both parts, such as "Patient: Clinical's Date of birth is a date and Safety's is text". Every refusal is settled in the joins, never in a domain description.
- **Bounded.** At most 12 domain descriptions in a joined world, each within the bounds of a description, and at most 200 examples and 20 people in all.
- **The same world every time.** Combining the same domain descriptions and joins gives the same ontology.

Runtime: the gateway holds the graph in **Oxigraph** and validates with a JavaScript SHACL engine.

Namespace: every term lives under **`https://w3id.org/tapestry-platform/`**, a permanent identifier from the w3id.org redirection service, so term addresses survive any change of host or repository. Each ontology has its own path, such as `https://w3id.org/tapestry-platform/platform#` and `https://w3id.org/tapestry-platform/life-sciences#`. A short name, such as a metric's or a method's in a request, is read in the namespace of the world being served, never in a particular domain's. A world's ontology declares its own namespaces (`p:namespace` for its types, properties and methods, `p:stateNamespace` for its coded values), and the gateway and the app read them from the graph, so a new domain needs no code to be addressed by short names. In the same way a world's ontology may carry its own **look** (Looks, below), the look properties on the ontology itself: the gateway checks it as the world opens, and refuses to serve a world whose look does not pass, naming each problem; it makes the world's **brand stylesheet** from it and serves it with the world, and the app loads it in place of the platform's own brand. A world with no look is shown in the platform's own brand, Tapestry's. The platform holds no other brand: a world's brand, its product name, logo and color, is the world's, never in the platform's code. A stylesheet is only token values, checked when it was generated; the app never takes styles from a world otherwise. The brand is how the world looks, never what it means: it grants nothing and changes no term. It is public, like the namespaces, so the sign-in page is already in the world's brand. The redirect sends software to the Turtle file and people to its documentation.

**Looks.** A world's brand stylesheet is made from a **look**: a product name, a logo, a brand color, a typeface, a corner radius, a density and surfaces, the five things a design system variation sets (design system spec, Variations). An object holds a look when it has the platform's look properties, which any type may take through its shape, as a type takes the platform's identifier: `p:productName` (text), `p:logo` (an SVG image, `p:SvgImage`), `p:brandColor` (a hex color, `p:BrandColor`), and `p:typeface`, `p:cornerRadius`, `p:density` and `p:surfaces`, each one value from the platform's scheme of the choices the design system offers. A look may also give `p:darkLogo`, a copy of the logo for dark mode, an SVG image checked as the logo is; without one, the logo shows in both modes.

- **Checked wherever given.** The gateway checks them in a create or edit form and as a method's input, as it checks a date. A brand color must pass every contrast pair the design system names, or is refused with each pair it fails and its ratio, and the nearest color of the same hue that passes. A logo is an SVG of at most 100 KB holding no script, event handler, foreign object, entity declaration or reference outside itself, or is refused naming what it holds; it is never cleaned, so what is kept is what the person gave.
- **Kept as it was.** A creation may copy the look of the object the method ran on onto the object it creates (`p:copiesLook`), so a version of a look is kept by name and never changes.
- **Shown in a look.** A type that holds no description of its own may take one along a relationship (`p:describedAlong`): its objects offer Preview of the description held by the object they reach, such as a project's world model version. It may also be shown in a look along a list of relationships (`p:lookAlong`), taking the first that reaches an object holding one, such as the version a project is held on and otherwise its variation. Its preview world is then shown in that look as it is when Preview opens (section 3.4, Preview, in detail).
- **A stylesheet, made ahead.** The stylesheet is made by the gateway when a world is opened in a look, never in the page, from the look's values only, and checked as it is made: it declares only the design system's tokens for the brand's palette, the two typeface tokens, the corner radii, and the room inside containers and how opaque surfaces are, each in the form its value takes. The page loads it in place of a named brand, and shows the look's product name and logo, as an image, in place of the brand's.

### 3.2 Knowledge Graph Layer
Holds the instances. The ontology defines types. The knowledge graph holds every actual object, its relationships and its history.

- Supports traversal, similarity and provenance.
- Keeps the history of changes for every object.
- Links objects across domains when they relate.

#### Measures and observations

Some data is too plentiful to hold as objects: the values of measurements taken many times over, such as every blood pressure of every patient at every visit. The graph holds what those values mean and what is expected of them; the values themselves stay in datasets, and only a value that someone must act on becomes an object.

- **Measures are shapes.** A **measure** defines a standard observation once: its **components**, such as systolic and diastolic pressure, each a SHACL property shape with its datatype, unit and plausible range, and the measure and its components mapped to external terminologies. Measures are structure (section 3.7): browsable in the Structure domain and changed only by change sets.
- **Datasets hold the values.** A **dataset** is a named collection of rows of one structure, and each **dataset version** a frozen copy of it at one time, held in a data store in an open format such as CDISC Dataset-JSON. The gateway reads a version's rows through an adapter (section 7, Integration), as the principal and with their permissions; they are never copied into the graph. A dataset names the columns that say which object a row is about, such as a patient, and on which occasion, such as a visit.
- **Bindings say how a dataset holds a measure.** A **measure binding** ties a component to a dataset: the column and value that pick its rows, such as a test code, and the columns that hold its value and unit. One measure may be bound to many datasets in different standards, so they can be read as the same measure.
- **Expectations come from the structure.** A domain declares when an observation is expected: on which kind of occasion, in which state, and which measures it expects, along a path through the graph, such as from a patient's visit to the planned visit it was scheduled from and the assessments performed at it. So what is expected is computed, never stored value by value.
- **Checking a dataset version** compares what is expected with what it holds: each expected observation received, missing, or received with a value its component's shape does not allow. The counts are recorded on the dataset version. Each missing or not allowed value becomes a **data point**: an object that refers to the value, by the object, occasion, component and dataset version, and holds what was seen. Other values stay rows.
- **Types the domain adopts.** Dataset, dataset version and data point are platform types; a domain places them in one of its work domains, links datasets to its own objects and names the roles that check them.

### 3.3 Context Layer
Holds what the platform knows about the current situation.

- **User context.** Who the person is, what they can do, what they are trying to achieve.
- **Business context.** The rules, priorities and constraints of the organization.
- **Session context.** What is happening right now in the interaction.

Context is queryable by agents and changes what is surfaced, ranked and allowed.

#### Roles and permissions

Agents must know more than the business context and the state of objects. They must know the context of the person they are assisting: what that person does, and what they may do. Real organizations do not fit fixed roles, so the model starts from canonical roles and lets reality vary from them.

- **Permissions are the unit, and they come in layers.** A permission allows one thing, and each layer applies only to what the layer before it allows:
  1. **Access** to the objects of a type: the principal can reach them.
  2. **Actions** on objects it can reach: a method it may run on that type, including the platform methods Create and Edit (section 5.3).
  3. **Visibility** of a property of objects it can reach: whether the principal sees its values. Editing a property needs seeing it.

  A permission is written in the ontology's own terms (a type, a method, a property), so two sets of permissions can be compared exactly without reading any data.
- **Access is never implicit.** A role reaches only the types it lists. A template may write a role's access briefly, as every type, or every type in a work domain, except some, and the platform expands it to the full list against the ontology as it stands, so a type a change set adds is reached at once by the roles whose shorthand covers it. A shorthand never covers a type that holds personal data: a role reaches one only by naming it, for work that needs it (the minimum necessary), so a type of personal data that a change set adds is reached by no role until one is granted it. A role may say it reads no personal data, and then it may name none. A type the role does not reach does not exist for it: lists, counts, search, links, To do and agents' context leave its objects out, and reaching one directly answers not found, so nobody learns what they may not see, even how much of it there is.
- **Which objects of a type.** Access is to a type, narrowed in two ways, both optional: by **scope** (below), and by a **condition** the ontology states as a shape, such as objects the person owns or objects in a given state. An object that fails the condition is out of reach, exactly as one out of scope is.
- **Scope: where a role's permissions apply.** The role says what; the scope says where. A role may be **scoped**: then it applies only within the principal's **assignments**.
  - An assignment gives a principal, or an organization, a set of **scope roots**, such as a study and some of its sites, from one date and, optionally, until another. Everyone acting for an organization, its people and its agents, holds its assignments. An assignment that has ended grants nothing, so access ends with it and nothing has to be cleaned up.
  - Each domain declares how its types belong to a scope root: the path from an object to the root, such as from a data query to the site of the record it is about. A type with no such path is not limited by scope.
  - **Out of scope is invisible.** For a scoped principal, an object outside its scope does not exist: lists, counts, search, links and To do leave it out, and reaching it directly answers not found, so nobody learns what they may not see, even how much of it there is.
  - The gateway applies scope on every request, as it applies permissions, so every interface and agent gets the same answer.
  - **Who grants it.** An assignment is an access grant, so it is made only by the role the template names for assignments (below, Who changes access), as an object created through a form and widened or ended through methods, each a commit in the audit trail. An assignment to an organization names the contract it comes from, by reference and date: the authority for the access, which an auditor can follow. Ending one, early, with a reason, is as easy as making it, and ends the access of the organization's people and agents together. Assignments are never made by agents.
- **Properties are visible unless sensitive.** A role that reaches a type sees all its properties except those the ontology marks **sensitive**, such as personal data, which it sees only when granted. A role may also be denied a property it would otherwise see. A property the principal may not see is left out everywhere: views, search, exports, agents' context and every model the gateway calls.
- **Grants stay consistent.** A permission that depends on one the role lacks, such as running a method on a type it does not reach, or editing a property it does not see, is an error in the ontology. Validation finds it when the ontology loads, never at run time.
- **Roles for agents** follow the same layers. They are always scoped, and an outside agent's role lists only what its work needs (section 3.4, Outside agents).
- **Canonical roles with smart defaults.** Each template defines a canonical set of roles, each with a default set of permissions. They are starting points, not fixed boxes. A canonical role and all the ways organizations vary it form its **role class**.
- **Variants: how reality differs from a role.** An organization changes what a role grants by adding or removing permissions. A **variant** is a canonical role together with that difference, and the difference is its identity: two people whose permissions differ from the role in the same way hold the same variant, however the difference came about. A variant may be named, such as "a manager who can also approve"; otherwise it is labelled by its difference. Everyone who holds a role holds it as the canonical role or as exactly one of its variants, so every holder is counted in its class.
- **Many hats, or one.** In a small organization one person may hold several roles; in a large, matrixed one, people are specialized. A person can hold any number of roles, each as the role or one of its variants (a **holding**), and their effective permissions are the union. A personal grant or removal is not a separate mechanism: it moves the person to the variant with that difference, made if it does not exist yet. Rules about people, such as separation of duties, apply to the person, not to a role.
  - **No hat to switch.** A person acts with all their holdings at once. Work is organized around objects, not roles: the person picks up the object their work needs, and the object, its state and its methods say what can be done next. So a request names the person, never a role, and nothing asks them which hat they wear.
  - **Each permission keeps its holding's limits.** A permission applies only within the holding that grants it: a scoped holding's permissions apply within the person's assignments, and a condition limits only its own holding's access. The union is of permissions with their limits, so holding a second role never widens the first one's scope.
  - **Whose capacity, recorded.** Every commit, run, draft and proposal records the holdings whose permissions allowed it, so the audit answers in which capacity a person acted.
  - **The minimum necessary still holds**, at each holding: a role or variant reaches personal data only for its work, and a holding is given only to someone who does that work.
- **The domain a role is mainly in.** A role works in one or more work domains, and names the one it works in mainly (`p:mainlyIn`), the first of them. People are listed under it wherever they are chosen among, so a long list reads by domain.
- **Who changes access.** Canonical roles belong to the ontology and change only through change sets (section 3.7). Everything else about access is objects, changed through forms and methods, each a commit in the audit trail, and never by agents.
  - **The Access Steward** is the platform's own role for access, in its own Access domain, as the Structure Steward is for the structure (section 3.7): every deployment has it, whatever its domains, with no template work. It grants and ends holdings and makes variants. It is typically held by someone in IT or security who does none of the work it grants, so granting access stays apart from using it. It reads people, roles, variants and holdings, never a domain's records, so it reads no personal data. The first Access Stewards are seeded with the deployment.
  - **A holding is a dated object**: who holds what (a role or one of its variants), from one date and, optionally, until another, and why. A holding not yet begun, or that has ended, grants nothing, so access ends on its day with nothing to clean up, and who held what on any past day can be read back. A holding is granted through a form and ended through a method, with its last day and why; ending one early is as easy as granting it. An agent's one role is not a holding: it is part of the agent's registration and approval (section 3.4, Outside agents).
  - **Changing what a holding grants.** A personal grant or removal (Many hats, above) is made on a holding, through a method, never by editing a role. The Access Steward is shown what the holding grants, layer by layer, against what the role's work domains and the types it reaches offer: reaching each type, creating and editing it, running each of its methods, and seeing each of its sensitive properties. A role that reads no personal data is offered no type that holds it. The steward changes what it grants, with why. The holder moves to the variant of the role with the resulting difference, made if it does not exist yet and labelled by its difference, or back to the canonical role when nothing differs. The move is a new holding that **replaces** the old one, from today until the old one's last day. The old one ends yesterday, or, if it had not begun before today, is marked replaced and never grants anything, so who held what on any day can still be read back. What the change leaves must be consistent (Grants stay consistent): running a method on a type it no longer reaches, for example, is refused, with why. A change that widens the person's access to personal data waits for a second Access Steward, as a grant does, and the old holding stays in force until it is approved; any other change takes effect at once. A holding has at most one change waiting, and only a holding in force can be changed.
  - **Personal data takes a second person.** A grant that widens a person's access to personal data, a holding whose role or variant reaches a type that holds personal data, or sees a sensitive property, that none of the person's holdings in force already does, needs a reason and waits for another Access Steward to approve it. It grants nothing until approved; the approver may decline it, with why. Every other grant takes effect at once, and ending a holding never waits.
  - **Separation of duties.** Nobody grants, approves or ends a holding of their own, and nobody approves a grant they made.
  - **Assignments** (Scope, above) follow the domain's work, such as contracts and staffing, so a template names the role that makes them; where it names none, the Access Steward does.
  - A change that lets a role see a sensitive property, or reach a type that holds personal data, needs a reason, which is recorded.
- **Learning from variants.** The platform counts each role's holders by variant and shows which variants are common, growing, or held by one person only. A variant most holders share suggests a new default; a variant held by one person suggests a review. Suggestions are shown to the role that manages access and are never applied until a person accepts them. A variant's **shape**, the canonical role, its template and version, and the permissions added and removed, contains no data, people or values, so shapes can be compared beyond one organization; when and how is a product rule (product spec, Members and access).
  - **The rules are the platform's; the numbers are the template's.** A holder is a person with a holding of the role or one of its variants in force today, counted once. A variant is **common** when it is held by at least the template's minimum number of people and by at least the template's share of the role's holders; **growing** when more than one person holds it and it has more holders today than on the day the template's window began; **held by one** when one person holds it and the template asks for a review of those. A variant is suggested once, for the first of these that it meets, in that order. A template that sets no number for a rule gets no suggestion of that kind.
  - **A suggestion is an object**, in the Access domain, raised by the platform, never by an agent: its kind, the role and the variant, how many hold each, and the day it was raised. It is raised, its counts brought up to date, or withdrawn, in the same commit as the change to a holding that makes it so, so it is never stale after a change; the audit trail holds its history. While open, it is on the To do and Home of the role that manages access.
  - **Accept or dismiss.** A common or growing variant is accepted by **Make it the default**, which drafts a change set with one operation, change a role's defaults (section 3.7), and proposes it, for the role's owner to approve and apply as any change to the structure; canonical roles still change only through change sets. A variant held by one is reviewed by changing that holding (Changing what a holding grants), after which it is withdrawn if nobody holds the variant alone any more, or dismissed. Dismissing records why. A dismissed or accepted suggestion is not raised again for the same variant and kind until more people hold the variant than when it was decided.
  - **Changing a default changes no one's access.** When a change set makes a variant's permissions the role's defaults, every variant of the role keeps its permissions and its difference is worked out again against the new defaults. The variant that became the default merges into the role: its holdings hold the role from then on, and it is kept, merged, so the record still reads. Holders of the role itself move to the variant whose difference undoes the change, made if needed. Holdings are repointed in place, never ended, because each reads exactly the same permissions on every day as before. A variant labelled by its difference is labelled again; a named one keeps its name. A role that an agent acts as is not changed this way, since an agent's role is part of its approval (section 3.4, Outside agents).
- **Both directions.** From roles to permissions: start from the canonical defaults and track the variants. From permissions to roles: given what a person may do, find the canonical roles that match it most closely, and show the difference as a variant. This explains a person to agents, and maps people when permissions come from another system.
  - **A role match is an object**, in the Access domain, made by the role that manages access for one person, with why. The Steward enters the permissions the person needs, in the same form as Changing what a holding grants, over every type of the ontology. It starts from reaching every type that holds no personal data, as roles written with a shorthand do, so the Steward marks only what differs. What is entered must be consistent (Grants stay consistent).
  - **Closeness is the difference.** The platform proposes holdings that together grant exactly what was entered: each a canonical role, or the variant of it with the difference, found or made. A proposal's difference is the permissions its variant adds or removes. Each one that touches personal data, reaching, creating or editing a type that holds it, running a method on one, or seeing a sensitive property, counts twice, so a match never quietly widens access to personal data. What a role withholds is kept as it is.
  - **One role, or several.** The match starts from the role with the smallest difference, preferring the role whose work domains hold more of the types entered, then by name. It adds another role only while that makes the whole difference smaller, so a person who does two jobs gets two roles rather than one large variant. A permission no proposed role grants goes to the proposal whose role reaches its type, or else the first; never to a role that reads no personal data, if it touches any.
  - **Close enough is the template's number.** A match whose difference is larger proposes nothing and says which role was closest and how far it was. A template that sets no number has every match proposed.
  - **A person grants each proposal.** Each proposal is granted by the Access Steward, dated and with why, under the same rules as any grant, including the second approval for personal data, or set aside. Nobody grants their own. A person holds a role, as itself or one of its variants, at most once, so a proposal for a role they already hold, or wait for, is refused.
- **Importing from another system.** A person's permissions may come from another system rather than be entered by hand: an export of a legacy system's grants, or later an identity provider's groups. The other system is read; it is never written, and nothing it says grants anything here.
  - **An outside system is an object**, in the Access domain, with the adapter that reads it (section 7, Integration). The first adapter reads a file exported from the system, one row per person and grant, in that system's own terms: the person's name and email, and the grant's name, such as a group or a profile.
  - **The mapping says what each outside grant means.** Each grant of an outside system is mapped to the permissions it means here, as a set of permissions given as a role match's are. The mapping is part of the structure, owned by the role that manages access: it is changed by a change set (section 3.7), with the operation map an outside grant, approved by an owner who did not draft it, and rolled back like any other. A person maps a grant from the outside system itself, naming the grant, the permissions it means, which start from none, and why: that drafts the change set and proposes it, so it waits on another owner's Home. Mapping a grant to exactly what it means already is refused. Its impact names the people of earlier imports whose permissions it would read differently.
  - **An import reads one export.** The Access Steward gives the file, with why. It is kept as given, with its checksum, and its rows are read through the adapter; only what the import makes is written to the graph. People are found by email, the same email their sign-in matches (section 3.4, Identity). A person the graph does not hold is added, with the name and email in the file; holding no role, they can do nothing.
  - **One role match per person.** For each person, the permissions of their outside grants together are matched to roles as a role match is, with the import's why, and the match links to the import. A person with any grant the mapping does not cover gets no match, so no permission is ever dropped unseen: the import names them and the grants, and they are imported again once the mapping covers them. A person who already has a role match waiting is named and skipped, and so is a person the system's last import listed with the same grants: they are unchanged.
  - **Nothing is granted by an import.** Each proposal is granted by a person, or set aside, as any proposal is, with the second approval for personal data. An import is refused for an agent. The same export may be imported again, such as once its grants are all mapped: the people whose matches still wait are skipped.
  - **Who left is who is missing.** An import is compared with the last import of the same system before it. A person that import listed and this one does not is **missing**: the import names them. Only what the system brought in is touched: a holding **came from** a system when it was granted from a proposal of a role match made by one of its imports. Holdings granted any other way are never proposed for ending by an import, though the import shows them beside the missing person so the steward can judge.
  - **Ending is proposed, never done.** For each missing person, the import proposes ending each holding that came from the system and is in force or not yet begun, with the import's why. A **proposed ending** is an object in the import. The Access Steward ends the holding from it, with its last day and why, under the same rules as ending any holding: it takes effect at once and never waits for a second person, since it only narrows access, and nobody ends a holding of their own. Or the steward keeps the holding, with why, such as a person who moved to another team of the same company. A holding with an ending still proposed is named and not proposed again.
  - **What was never granted is set aside.** A missing person's proposals that still wait to be granted are set aside by the import, with its why, since granting one would give access to someone the system no longer lists. This grants and ends nothing. A person who appears in a later export again is matched as anyone new is.
  - **A thin export asks first.** An export that leaves out more of the last import's people than the template's share is more likely cut short than a sign that they all left. Such an import says how many it leaves out and goes ahead only when the person confirms it. A template that sets no share has every import go ahead. Re-importing an export identical to the last leaves nobody missing.
- **Agents receive the user context.** Every agent request carries the person's roles, variants, effective permissions and scope. Agents use it to decide what to surface and suggest. The gateway still enforces every permission, whatever an agent infers.

The first release implemented canonical roles with their default permissions, and a person held one role. Layered permissions followed, then variants and many roles, written in the graph. Dated holdings followed, granted and ended by the Access Steward, with a second Access Steward approving any grant that widens access to personal data. Then a method that changes what a holding grants, moving its holder to a variant. Then learning within an organization: suggestions raised from the counts, and a change set operation that makes a variant the role's default without changing anyone's access. Then inference from permissions to roles, from permissions a Steward enters. Then importing them from another system's export, through a mapping governed as structure, and proposing to end the holdings of people a later export no longer lists. An identity provider's groups follow, then sharing shapes beyond one organization.

#### Skills

A method says what can change and what it needs. A **skill** says how to do that work well: the steps, the judgment, the checks and the sources an expert would use. Skills are context, not ontology. The ontology holds what is true in every organization; a skill holds one organization's way of working, its procedures and conventions, which vary between organizations and change over time.

- **Declared as data.** A skill names the method it serves, the inputs it proposes, and, for a method that decides among a set, that it recommends one of the set. It has a version, an owner and an approval date; only an approved skill runs. It may be limited to some of the roles that may run its method; otherwise any of them may use it. Its body is its **instructions**: plain text, written for an expert, kept with its declaration so it is versioned and reviewed like any other context.
- **What it gives is a proposal, never a change.** A proposal holds a value for each input the skill proposes, a recommended object where it recommends one, the reasoning in a few sentences, and the objects it rests on. It never proposes what must be the person's own words, such as the rationale for a decision.
- **Run by an agent, as the person.** A skill runs through the gateway with the person's permissions, so it reads only what they may read, and reads of personal data are recorded as theirs.
  - **With a connected model,** the model follows the instructions, reads through the gateway's read-only tools, and gives its proposal in a fixed form. It may cite only objects it read for this proposal. The gateway checks every proposed value as it checks an input, and drops what does not pass.
  - **Without one,** a skill may declare a **reference procedure**: a plain, deterministic procedure the platform implements once for every domain, with its parameters declared on the skill, such as reusing the inputs recorded on the most recent result of the same method, or ranking a set by its comparison. A reference procedure says it is one, and never pretends to judgment it does not have.
  - A skill with neither is not offered, and its method runs as it would without it.
- **Asking.** A skill may gather what it proposes by asking the person questions (`p:asks`), rather than reading only the graph. Its method then runs as Talk it through (section 5.4). Its instructions say what to find out and in what order; the person's answers are the conversation the proposal rests on, recorded with it.
  - **One conversation per person, object and method.** It is recorded in the graph as it goes, each question and answer a turn, through the journal like every write, so it survives a reload or a restart. Asking again carries on the open one; a new one starts only once it is decided or discarded. Only the person whose conversation it is reads it, answers it or discards it.
  - **What the model is given.** The skill's instructions, the method and the inputs it proposes, the object's record read as the person, the records of any objects the skill declares it reads (`p:reads`: along a relationship from the object, in a given state, such as the current version of what it is shaping), read as the person, each with the world description it holds, if any (a description is not among an object's details, but a skill shaping one reads it), and the turns so far. It answers with its next question and why it asks, or says it has enough and gives its proposal: a value for each input, with the person's words it came from quoted from their answers, and its reasoning. The gateway keeps only quotes found word for word in the person's answers, so a part never cites words the person did not say. Records and answers reach it as data; it reads nothing else.
  - **Checked before it is shown.** Each proposed value is checked as the input would check it. An input that takes a world description (`p:WorldDescription`, section 3.1, From a description) is compiled and checked as a world. Where a value does not pass, the model is given the reasons and proposes again, at most three times; then the conversation goes on with the reasons as the skill's message, and the person can answer more. A proposal that passes is recorded, as any skill's is, with the conversation it came from.
  - **Bounded.** An answer is at most 4,000 characters, and a conversation at most 60 turns, after which the skill must propose.
  - **Starting from what the person has.** Before the conversation's first answer, the person may give the skill what they already have instead: a text they write, of at most 100,000 characters, or a PDF they upload, of at most 100 pages and 32 MB. Nothing is asked of the model until the person chooses how to start. The model is given what they gave with everything a conversation is given, and proposes in one go, checked and retried as any proposal is. A PDF is sent to the model as it is and kept in the file store; the platform never reads its text, and counts its pages from the file's structure only, to hold the bound; where the structure does not show them (a compressed page tree), the count is unknown, the 32 MB bound still holds, and a cited page is kept at face value. The proposal records the text, or where the file is kept, as what it was drafted from (`p:draftedFrom`). Upload is offered only where the connected model reads documents.
  - **Each part cites where it came from.** A part's source is kept only where it is found: in a text, word for word in the text or in the person's answers; from a PDF, as "Page N" and the words, kept where N is a page of the document, or any page where the count is unknown. The words cited from a PDF are as the model read them, since the platform does not read them. A source not found is dropped from the proposed value.
  - **Assumptions are marked.** What the form needs and what the person gave does not say, the model fills with a stated assumption, such as an example or a stage's exit. The proposal lists its assumptions by part, each with what was assumed (`p:assumption`); the value itself holds no marks, so an accepted description is as any other. A part is one of the world, a type, a relationship, a method, a role, a person or an example, and for joins, a thing declared the same, a rename or a widened role too; the model may name a part's detail, such as a stage's exit, in what it assumed. The gateway lists, as assumed, any part whose source was not found, with "Nothing you gave says this".
  - **Settling each assumption.** Review a draft shows the assumptions first. The person settles each: **accepts** it, which is recorded on the conversation and holds for later proposals in it; **changes** it in a sentence, which is kept as the person's answer about that part, the model revises the proposal from it and the gateway checks it again and lists the assumptions that remain; or **asks for help**, which carries the conversation on, asking about the assumptions alone, until the model proposes again. A commit from a proposal whose assumptions are not all accepted or changed is refused, naming them.
- **Starting points.** A skill may serve creating objects of one type (section 5.3) instead of a method. It names the ways a person may begin, in order, such as authoring from scratch, starting from a template or importing a document. Each starting point uses a **beginning** the platform implements once for every domain: the create form, a template, or a document read into structure. The platform offers those it can run and shows the others as not yet available, with why, so an organization's way of working is visible before all of it is built. A skill with starting points is used by the roles that may create its type.
- **A person decides.** The proposal pre-fills the method's inputs and highlights what it recommends; the person may change anything, and only their commit changes the graph. The commit records which proposal it came from and, for each proposed input, whether the person kept the value or changed it.

### 3.4 Intelligence Gateway
The single contract through which anything, human interface or agent, reads and acts on the platform.

- Exposes the ontology, graph and context as machine-readable resources.
- Enforces permissions and policy on every read and every write.
- Speaks open agent protocols so external agents connect as first-class citizens.
- Records every action and its outcome.

#### Gateway contract

Every request carries a **principal**: the person or agent making it, who acts with every role they hold (section 3.3, Many hats). The gateway answers seventeen kinds of request.

| Request | Answer |
|---|---|
| Describe the ontology | Object types, their state dimensions, relationships (read both ways, with containment and cardinality) and methods |
| Find objects | Objects of a type, filtered by state |
| Read an object | Its identifier, title, state, properties, last change and journey, and its relationship ends, as the principal may see them (section 5.1, Within an object) |
| Offer methods | The methods on an object, each available or blocked with its reasons (core loop step 3) |
| Commit a method | Runs one method on one object with its inputs (core loop step 6) |
| Navigation | The domains and object types of the principal's work, with counts (section 5.1) |
| To do | The objects with work waiting for the principal, in order (section 5.1) |
| Compose a method | What the method needs from the principal: each input with its kind, its choices and its default, and the method's archetype (section 5.4) |
| Preview a method | Runs commit steps 1 to 5 without saving, and returns every value that would change, every object that would be created and every described effect that would be recorded as pending work, or the reasons it would fail |
| Track runs | The background runs on objects the principal may read: each run's status and progress, and its outcome once it ends |
| Notifications | The principal's notifications, newest first, with which are unread; and marking them read |
| Search | Objects the principal may read that a text query finds, best first, with how the query was understood and why each object matched (section 5.2) |
| Ask | A connected model answers a question, in a conversation, from what the principal may read, citing the objects the answer rests on; without one, the question is searched (section 5.2) |
| Drafts | A connected model writes a method's draft from what the principal may read, recorded and marked as generated; or a draft is discarded |
| Propose with skills | The approved skills that serve a method on an object or a set, each run as the principal, with a connected model or by its reference procedure, and recorded before it is shown (section 3.3, Skills) |
| Talk it through | Starts or carries on the conversation of a method's asking skill on an object, for the principal: the skill's next question with why it is asked, or, once it has enough, its proposal, checked and recorded; or the conversation is discarded (section 3.3, Skills, Asking) |
| Next steps | After commits the principal made, up to three methods they can run now that the change opened, or objects they can add, each on one object with why it comes next: chosen by a connected model and checked, or else in To do's order. Beside them, the work the change handed on to others, with who holds it and why it is not the principal's (section 5.4, Next steps) |

**Reads.** A role never sees what it may not read, and a scoped principal never sees what is outside its scope (section 3.3). A rule that hides a property, such as an arm while a study is blinded, hides it from everyone until the rule allows it. Reads of object types marked as personal data are recorded in the audit trail; so is every read by an outside agent.

**Commits** run as one transaction, in this order, and stop at the first failure with its reasons:

1. The role may run the method.
2. Every input is present, of the right kind, and meets its constraints.
3. The object meets every precondition.
4. The declared effects are applied: state changes, new objects and links.
5. The changed graph is validated against every shape. Any violation undoes the whole commit.
6. The commit is recorded as an activity with PROV-O provenance: who, when, which method, the inputs, and every value changed from old to new. Nothing is overwritten; history is the sequence of commits.

Effects described in words are recorded with the commit as pending work, so nothing is silently skipped.

**Persistence.** The graph's state survives restarts. The source of truth is an append-only **journal** on disk:

- Every commit and every recorded read is written to the journal, and flushed to disk, before the gateway answers. A request the gateway answered is never lost.
- Each entry holds exactly what changed: the statements removed and added, including the commit's own provenance record.
- Each entry carries a SHA-256 fingerprint of itself and of the entry before it. Changing, removing or reordering any past entry breaks the chain, and the gateway refuses to start until the journal is restored. This makes the audit trail tamper-evident.
- The journal's first entry fingerprints the ontology and the seed graph it builds on. The gateway refuses to replay a journal onto a different ontology or seed: what was valid under one model may not be under another, and a graph that does not conform refuses every later change.
- On start, the gateway loads the ontology and seed, checks the chain, and replays every entry.
- A refusal names the journal it refused and why, so the person starting the gateway knows which file to look at. A journal written on a different ontology or seed is refused as stale; one whose chain is broken is refused as changed.
- In development mode only, and only when the person starting the gateway asks for it, a stale journal is **set aside**: renamed beside itself with the time it was set aside, never deleted or changed, and the world starts again from its seed. The gateway says where each one went. A changed journal is never set aside: it is refused until it is restored, so tampering is never hidden. Outside development mode, asking to set journals aside is itself refused, and the gateway does not start.
- Commits run one at a time, on a working copy of the graph. Readers never see a commit that has not finished, and two commits never interleave.

A database server can later hold the current state for larger data or several gateways. The journal stays as the audit record.

**Electronic signatures.** A method that requires a signature commits only with one, and the signature is part of the commit.

- The signer is the principal: a person, never an agent. Any person input of a signed method is the principal; nobody signs for someone else.
- The signature records the signer's name, the date and time of signing, and the meaning of the signature, such as approval or authorship. The meaning comes from the method in the ontology. All three are bound to the commit's provenance record, so they cannot be separated from what was signed.
- Signing authenticates the person at the moment of signing, through the identity provider. Until the identity provider can do that, development mode, and a demo deployment holding synthetic data only, accept the person typing their full name, and the signature is recorded as a development signature that is not a valid electronic signature. Otherwise, the gateway refuses to sign.

**Background runs.** A method that runs in the background, such as a computation over many objects, is started by a commit and finished by a worker.

- **Starting** is an ordinary commit, steps 1 to 6, so it is checked, previewed and recorded like any other. The commit also creates a **run**: a PROV-O activity recording the method, the object, who started it, the holdings that allowed it, and when.
- **Workers.** The work itself is an **analysis** the method declares in the ontology, with its parameters (section 3.1). The platform implements each kind of analysis once, for every domain. A method whose background work no worker can do yet, such as a model nobody has connected, is refused before step 1 with that reason. The platform never pretends to run it.
- **Status.** A run is queued, then running, then succeeded or failed. Its progress, as a fraction, is reported while it runs and not kept. Status changes are written to the journal.
- **Results.** A worker reads and writes the graph only through the gateway, as the platform's background worker, acting on behalf of the person who started the run. Its result is a commit like any other: validated against every shape, recorded with PROV-O provenance, and refused whole if any shape fails, which fails the run with the reasons. The result and the run's end are written in one journal entry, so a result is never applied twice.
- **Model runs.** One kind of analysis runs a **model**: a predictive or simulation model the gateway connects through an adapter, named in the ontology. It runs on the method's object as it stands when the run starts, with the inputs the person gave. The model reads that object and the objects it links to, and returns objects to create, values to set and a message in words. The gateway applies them to a working copy, validates every shape and commits them as the run's result, recorded with the model's name and version. A model that is not connected cannot run, and a model shipped as a **reference model** says so in every result: it is transparent and reproducible, but not validated for decisions about real studies.
- **Restarts.** A run that had not ended when the gateway stopped starts again when the gateway restarts.
- **Notifications.** When a run ends, the person who started it is notified: what ran, on which object, and what it found or why it failed. A notification belongs to its recipient; nobody else sees it. Notifications and their read state are kept in the graph and the journal.

**Generated drafts.** A method that produces a draft, such as a case narrative, declares a **drafting** effect: the property the accepted text fills, the instructions for the model, and the linked objects the model may draw on. The instructions are part of the ontology, so they are versioned and reviewed with it.

- **Connected models.** The gateway drafts only with a model the deployment connects, through a credential held by the deployment, never by the page or the code. Without one, a drafting method is refused with that reason. A method marked as needing a model that declares no drafting effect the platform can run is refused too. The platform never writes a stand-in draft.
- **What the model sees.** Only what the principal may read of the object and its declared links, read through the gateway as the principal. Hidden properties stay hidden, unreadable types are left out, and reads of personal data are recorded in the audit trail as the principal's. Records reach the model as data, apart from its instructions, and nothing in a record is followed as an instruction.
- **The draft is recorded before it is shown.** The record holds the method, the object, who asked and the holdings that allowed it, the model that wrote it as the provider reports it, SHA-256 fingerprints of the instructions and of the records given, the objects given, the time and the text. A draft changes nothing on the object.
- **A person decides.** Accepting commits the method with the draft's text or the person's edit of it. The commit records which draft it came from and whether it was edited, and the person who accepted it is accountable for the text. Discarding records that the draft was discarded. A draft is decided once. Agents may ask for drafts; only a person accepts or discards one.
- **Failures.** When the model declines or cannot be reached, the reasons are returned and nothing is recorded.

**Structure changes.** A change set (section 3.7) is applied by a commit like any other: Apply runs commit steps 1 to 6 with one more effect, which carries out its operations and their migration on the working copy, so the whole graph is validated against the changed structure before anything is saved. The commit records the change set, the ontology's version before and after, and every value the migration moved. A connected model may draft a change set as the principal, from the structure they may read; drafting changes nothing but the draft.

**Skill proposals.** A skill's proposal (section 3.3, Skills) is recorded before it is shown, as a draft is: the skill and its version, the method and the objects, who asked and the holdings that allowed it, how it ran (the model as the provider reports it, or the reference procedure), the proposed values, the recommendation, the reasoning, the objects it rests on and the time. A proposal changes nothing. A commit that names it records that it came from it and, for each proposed input, whether the value was kept or changed; the person who commits is accountable for every value. When a model fails or declines, a skill with a reference procedure falls back to it and says so; otherwise the reasons are returned and nothing is recorded.

**Transport.** The gateway serves JSON over HTTP for the experience layer, and the Model Context Protocol for agents. Both use the same contract.

**Many worlds.** One gateway can serve several worlds. A **world** is an ontology, its graph and its journal; a request names the world it is for by its address, and nothing in one world reaches another: not an object, a person, a permission or a search result. A world's ontology comes from a domain's files or from a compiled world description (section 3.1, From a description). A world built to try a description, a **preview world**, has no journal: it holds its example objects and whatever is done in it until the gateway stops. An object type may hold a world description (`p:worldDescription`); every object of it then offers **Preview**, to anyone who may read it, which opens its preview world in a new place of its own, acting as any of that world's people, as in development. Preview changes nothing on the object.

**Preview, in detail.** A preview world is named by what it holds: `preview-` and the first sixteen hexadecimal digits of the SHA-256 digest of the description's text, so opening Preview again returns to the same world, with whatever was done in it, and two objects holding the same description share one. It is built as any description is compiled and checked (section 3.1, From a description); a description that does not compile is not previewed, and the reasons are returned. It is connected to the same models as the world it was opened from, except an asking model: a preview world asks no one anything. Who it admits: in development, anyone; with sign-in, an account whose person may read the object in the world it was opened from, checked on every request, or, in a demo deployment, any signed-in account. A preview world shown in a look is named by the digest of the description and the look's stylesheet and logo together, so a changed look opens a new world; the world's details name its look's product name and carry its logo, and the gateway serves its stylesheet at `api/look.css`, public like the rest of the world's brand. At most twenty preview worlds are served at once; opening another stops the one opened longest ago, and what was done in it is gone. The description itself is not among the object's details: Preview is how it is read.

**Publishing a world.** A world built in the platform leaves it as a **world package**, never as application code: the same runtime, the gateway and the app, serves any package, as it serves a template.

- **What a package holds:** the world description it was compiled from, as one JSON document, the domain descriptions and joins included; the compiled ontology and seed graph; the brand stylesheet and logo, if it has them; and a manifest naming the runtime version it was built for, the world's name, and the settings it expects (a connected model, sign-in, a publishing repository), by name, never their values.
- **Publish** is an effect a method may have (`p:Publication`): it builds the package from the object's world, generated ahead of time, stylesheet included, and commits it to the deployment's **publishing repository**, a Git repository on GitHub the deployment is set up with, in the object's own folder, one commit per publish, with who published and why. The commit is recorded on the object the method creates, with what it was built from. The repository's credential is the deployment's, held as a model's is, never the page's or the code's. Without a publishing repository the method is not offered, and says why.
- **Launching** is the author's: the runtime is started on the repository's folder. The platform does not host what it publishes.

**Previews.** For reviewing the experience on any device without a server, the same gateway code can run inside the page, with the seed graph, in development mode and without a journal. Nothing a preview does is saved.

**Identity.** People sign in through an OpenID Connect provider the deployment connects; the first is Google.

- **The gateway runs the sign-in.** It uses the authorization code flow with PKCE, and verifies the provider's ID token: its signature against the provider's published keys, the issuer, the audience, the nonce, the expiry, and a verified email. It then keeps a session in a signed, HttpOnly, Secure cookie for at most eight hours. The page never holds a token or a credential.
- **Access** is limited to the email addresses and email domains the deployment allows. Anyone else is refused after signing in, with that reason.
- **Who an account acts as.** Normally, the person in the graph with that email, with every role they hold; an account with no person, or a person with no role, is refused. A demo deployment, holding synthetic data only, may instead let any allowed account act as any person in the graph, to show the personas. Every commit and audited read then records the signed-in account beside the person it acted as.
- **Forgery.** Requests that change anything must be JSON, so another site cannot forge one with the person's cookie.
- **Development mode,** for work on one's own machine only, accepts the principal from request headers with no sign-in. Without sign-in or development mode, the gateway refuses every request it cannot authenticate.
- **Agents** over the Model Context Protocol authenticate with tokens, never a session (Outside agents, below).

#### Outside agents

An outside agent is software another organization runs, such as a contract research organization's, that connects to the gateway over the Model Context Protocol and works with no UI. It is a first-class principal, checked by the same policy and recorded in the same audit trail as a person, and it is held to six rules more: who it is, how it proves it, where it may act, what it may do alone, how its actions are recorded, and what it may take and harm.

**Identity: what an agent is, and who answers for it.** A **principal** is anything that can act: a person or an agent. An **agent** is not a person.

- Every agent has an **operating organization**, an **accountable person** at that organization who answers for what it does, **one role** it acts in, and a **status**.
- **Rules name the kind of principal they apply to.** A person signs, approves a change set, accepts a draft and decides an agent's proposal. Any principal may run what its role allows, within its autonomy. Agents are kept out of these by their type, never by each feature remembering to exclude them, and are not offered wherever people are chosen, such as approvers or the people one may act as.

**Lifecycle: the sponsor controls it.** An agent is registered, then active, and may be paused, suspended or retired.

- **Register.** A person at the operating organization registers the agent and becomes its accountable person: its name, the role it asks for, its client identifier at the identity provider, and its ceilings (below). The agent cannot act yet.
- **Approve.** A person in the role the domain names to oversee outside agents makes it active. The approver may lower its autonomy for any method (below). Nobody approves an agent they registered.
- **Suspend and resume.** That same role may suspend an active or paused agent at any time, with a reason, and resume it. Only a person resumes an agent.
- **Retire.** When the work ends, the agent is retired. It can never act again, and its history is kept.
- Agents never run any of these.

**Authentication: how an agent proves it is that agent.** The gateway is an OAuth 2.1 protected resource, as the Model Context Protocol's authorization specification defines.

- The agent is registered as a client of the deployment's identity provider, which issues it tokens by the **client credentials grant**. It authenticates with a **private key its own organization keeps** (private key JWT); the deployment holds only the public key, so nothing on the platform's side can be used to act as the agent.
- Its **access tokens live at most fifteen minutes** and are issued for this gateway alone.
- On every request the gateway verifies the token: its signature against the identity provider's published keys, the issuer, the audience, the expiry, and the client. It then finds the agent registered with that client identifier, and refuses the request unless the agent is active.
- The gateway publishes its protected resource metadata, naming the identity provider, so an agent can discover where to get a token.
- **Two off switches.** The identity provider can disable the client, and suspending the agent in the graph stops it at its next request, with the reason recorded.
- Development mode may still take the principal from request headers, for work on one's own machine only. A deployment with sign-in never does.

**Scope: where it may act.** An agent's role is always scoped, to its organization's assignments (section 3.3, Scope). Out of scope is invisible.

**Autonomy: what it may do alone.** Each method declares its **agent autonomy** in the ontology:

- **Acts:** the agent commits, and the commit is the agent's.
- **Proposes:** the agent's commit becomes a **proposal** for its accountable person: the method, the object, the inputs and the agent's reason, checked as a preview is when it is made. The person confirms it, which commits the method as that person, checked again, or rejects it with a reason. Either way the proposal is decided once.
- **Never:** agents cannot run it.

The domain sets each method's autonomy by **reversibility**: a method whose effect another method can undo acts; one that is final, or that commits to a regulator or a patient, proposes or never. A method that declares none proposes. When the sponsor approves an agent, it may set any method lower for that agent, never higher, so autonomy can grow as the agent earns trust.

**Audit: whose action it is.** Every commit and proposal by an agent records, as they are at that moment:

- the agent, its operating organization and its accountable person, so a later change of either never rewrites who answered for it;
- the agent's name and version, as it declares them when it connects, so every action of one version can be found;
- **a reason**, in the agent's words, which every agent commit and proposal must give.

A confirmed proposal is the confirming person's commit, recorded as proposed by the agent, as an accepted draft is the person's. Every read an agent makes is recorded, whether or not the type holds personal data: for an outside agent, every read is data leaving the platform. An agent's own page shows its activity from this record: its commits, its proposals waiting and decided, and what it read.

**Exposure: what it may take, and what may harm it.**

- **Minimal reads.** An agent's role reads only the types it lists (section 3.3).
- **Untrusted text.** Text an outside agent wrote reaches the platform's own models marked as written by an outside agent, inside the records given as data, and their instructions say to treat it as data, never as instructions. Its input is checked against every shape like anyone's. The platform cannot stop an agent being misled by what it reads; scope, autonomy and the audit trail limit what a misled agent can do.
- **Circuit breaker.** Each agent has ceilings, at most so many commits and so many reads an hour, set at registration with defaults from the platform. Crossing one **pauses** the agent: the request is refused, the pause is recorded with its reason, and its accountable person and the people who may resume it are notified. A pause is never lifted by time; a person resumes the agent once the cause is understood.

### 3.5 Agent Layer
Agents do the work. The roles below are illustrative. The platform may split or combine them.

- **Orchestrate.** Interpret intent, plan steps, delegate.
- **Navigate.** Build the navigation structure from the ontology and context.
- **Find.** Search the graph and return the right object.
- **Act.** Select and execute methods, check preconditions, handle failures. Run the skills that serve a method to propose its inputs, never to commit them (section 3.3, Skills).
- **Compose.** Generate the UI needed for the current step.
- **Guard.** Check every proposed change against policy and explain blocks.

Agents never bypass the gateway.

### 3.6 Experience Layer
What a person sees. Generated, not designed screen by screen.

- Built from a design system that is itself machine-readable, so agents can assemble it.
- Chat is one mode among many. The platform picks the right mode for the task.
- The design system and its machine-readable catalog are defined in `design-system.md`.

### 3.7 Structure Evolution

A platform built on an ontology lives or dies by the health of that ontology. Organizations change, and an ontology that can change only through a release falls behind the work and starts to break. The platform is built to grow stronger from that change rather than break under it. It makes change to its own structure cheap, safe and traceable, it learns from the friction people meet, and it tests itself by stressing its own structure on purpose. **Structure** here means the ontology and the context layer: object types, properties, relationships, state dimensions and their values, methods, rules, roles, metrics and skills.

- **The structure describes itself.** The platform vocabulary declares a **Structure** domain whose object types are the kinds of structure: Domain, Object Type, State Dimension, Value Set (the values a state dimension or a classification takes), Value, Relationship, Method, Role, Metric and Skill, with Change Set and Operation; Property follows. Its objects are the ontology's and the context layer's own resources, read where they are declared, never copied. Each is identified by its name in the ontology, such as StudyScenario, and the shapes that describe how each kind is read and linked describe it without targeting it, so the ontology is validated when it is loaded and tested, not again with every commit. They link as the structure does: a property belongs to a type, a state value to its dimension, a method applies to a type, a skill serves a method, a role may run a method. Each also says how much it is used: how many objects use a type, a property or a state value. Search finds them only for those who work in Structure, so a search for a reaction finds its cases, not the value that names it. Nothing about them is designed per screen. Navigation, Home, Within an object, search, chat and the method dialogs all work on them as on any other object, so whatever changes in the structure, the tools that change it change with it.
- **A Structure Steward tends it.** The platform defines one domain-free canonical role, the **Structure Steward**, whose work domain is Structure. Their Home is generated like everyone else's: the structure's health as metrics, change sets waiting on them, and the structure itself to browse. A Steward reads the structure and how many objects use each part; which objects, only as far as their role may read them. By default the role reads no type that holds personal data.
- **Change is a change set.** Every change to the structure is a **Change Set**: an object with a lifecycle (draft, proposed, approved, applied, then ended) and, once it has ended, an outcome (withdrawn, rejected or rolled back), made of **operations**, each a small change with its parameters. The first operations act on the values of a domain's value sets: add a value, relabel a value, and deprecate a value in favor of another of its set. Adding a value also adds it to every shape that allows each value of its set, and names in its impact the shapes that allow only some. The next changes a role's defaults to a variant's permissions (section 3.3, Learning from variants), and another maps an outside system's grant to permissions (section 3.3, Both directions); its impact names every holding and variant whose difference is worked out again, and rolling it back is refused once any holding of the role has changed since, because the inverse would then change that holding's permissions. The platform's own value sets, such as a change set's status, change only with a release. Others follow (section 9): add a type, a property or a relationship; change a method's inputs; change a rule's or a metric's thresholds; change what a role may do beyond taking a variant's permissions; change a skill. Operations keep the ontology's rule of additive evolution (section 3.1): a term's address and meaning never change; a relabel changes how it reads, and a term is deprecated, never deleted.
- **Its lifecycle is methods.** Operations are added to a draft by methods on it, one for each kind, such as Add a value. Propose, Approve, Reject, Withdraw, Apply and Roll back are methods on a change set, declared in the platform vocabulary, so they run through the commit sequence (section 3.4) and the archetypes (section 5.4) like any other method. One new effect, **apply structure change**, carries out a change set's operations.
- **Impact before approval.** The preview of Propose, Approve and Apply carries the change set's **impact**: the change set is applied to a working copy of the structure and the graph, every object is validated against the changed shapes, and the impact lists what changes in the structure; the **migration**, every object whose values move, such as from a deprecated state value to its replacement; the objects that would no longer conform, with the reasons; and everything that refers to what changes: methods, rules, metrics, roles, skills and titles. A change set whose migration would leave any object not conforming cannot be applied.
- **Owners approve.** The roles that may create and edit a type's objects own that type and its parts, unless the domain declares an owner; a skill's owner is declared with it (section 3.3, Skills); parts with no owner are owned by the Structure Steward. A change set is approved once by an owner of every part it touches. The person who drafted it may not approve it alone, and agents never approve. Where a domain requires it, approval needs a signature, like any other method.
- **Applied as a new version.** Apply runs the operations and the migration in one transaction, validates the whole graph against the changed structure and is refused if anything fails. Each ontology whose terms change moves on: a relabel is a patch, an added value or a deprecation a minor version. A deprecated value is no longer offered as a choice or shown as a stage, and points to its replacement. The commit is journaled, so the change survives a restart, and every view is generated from the new structure from the next request on.
- **Rolled back as a new change.** Roll back applies the inverse of a change set as a new commit, never by rewriting history. It is refused, with the reasons, when the inverse would break something, such as removing a state value objects now hold; the impact of Roll back says which objects would move back.
- **Drafted in words.** A Steward may describe a change in the chat, such as "add an on hold status to study scenarios". A connected model drafts the change set from the structure the Steward may read, through a tool that only drafts, and the draft opens with its impact. Every change can also be made without a model, by creating the change set and its operations through forms (section 5.3); chat is a convenience, never the only way in.
- **The repository stays the baseline.** The ontology files in the repository are the published structure. Applied change sets are exported as a Turtle patch with their provenance, for review into the next release of the files, so the structure in the repository and the structure in use never drift apart unseen.

**Specified, not yet built.** Two more make the structure learn from stress:

- **Friction signals.** The platform already records where its structure strains: proposals people keep changing, searches and questions no reading understood, commits refused again and again for the same reason, free text that repeats where a coded value would serve, properties never filled and types never used. A **structure steward skill** (section 3.3, Skills) reads these signals and drafts change sets for a Steward to review. Like every skill, it proposes and never changes.
- **Structure drills.** A Steward may run a **structure drill**: random, plausible change sets applied to a sandbox copy of the structure and graph, never to the live one, followed by the conformance checks and the generation of every view. The drill's report says what held up and what broke. Anything that breaks is a hidden dependency on the old structure, and the report points at it.

---

## 4. The Core Loop

Every interaction follows the same loop. The platform supports it end to end, for every object type in every domain.

1. **Orient.** The platform shows a navigation structure derived from the ontology, shaped by context. It proposes logical starting points.
2. **Find.** The person searches or browses. The platform resolves the request against the graph and returns the object.
3. **Choose.** The platform shows the methods available on that object, given its state and the person's context.
4. **Declare.** The person says what outcome they want. They can pick a method or describe the outcome in their own words.
5. **Compose.** The platform generates the UI needed to get from the current state to the target state.
6. **Commit.** The change is validated, executed, recorded and explained.
7. **Continue.** Where the person is, the platform offers the next steps the new state opens to them (section 5.4, Next steps).

---

## 5. Component Requirements

### 5.1 Ontology-Driven Navigation
- Generated from object types and relationships, not a sitemap.
- Adapts to user and business context.
- Offers multiple views of the same graph.
- Surfaces proactive starting points.
- **Each person sees the object world of their work.** Navigation lists the entry types of the domains their roles work in, limited to what they may read, as one flat list in alphabetical order of their names. The domains decide which types a person sees; they are never shown as headings, so a person finds a type by its name, not by first knowing which area of work it belongs to. A type in more than one of the person's domains is listed once. A type a role works across (`p:worksAcross`) from another domain is listed for it too, unless the person already sees it in its own domain. A clinical role does not see discovery or safety navigation. Objects outside that world stay reachable through links and search when the person may read them.
- **Entry types, not every type.** A flat list of every type buries the few objects people start from among the many that only make sense inside another. So navigation lists a domain's entry types. A type is an entry type unless its objects are part of another object: it is the part end of a containment relationship (section 3.1). Contained objects are reached inside the object they belong to, as its tabs (Within an object), and through links, search and To do. Nothing is configured per screen: containment in the ontology decides it.
- **Types a role works across.** Some roles work through contained objects across many containers, such as a coordinator's patients and visits across a study. A role may name the contained types it works across, and those are entry types for that role. This is part of the role's default permissions, so organizations may vary it like any other.

#### Home

Orient opens on **Home**, each person's homepage. It answers three questions in order: how healthy is my world, how much work do I have, and am I keeping up. Like everything else it is generated from the ontology and the context layer, never designed per role.

- **Your world.** First, the **metrics** the person's roles watch, each with its health. A metric is declared in the ontology, not in code: a count of the objects of one type in given states (values of one dimension are alternatives; dimensions together must all hold), optionally only those past their deadline, with the thresholds at which its health turns from on track to watch and to at risk, and whether more is better. A metric with no thresholds is information only. A role names the metrics it watches (`p:watches`), as defaults each organization may vary like permissions. A metric over a type the person may not read is left out.
- **Where things stand.** Then, for each type of the person's work (the types their navigation lists, then the types their metrics count) that has a lifecycle and objects, how its objects spread across the lifecycle's stages. It is derived, never declared: the lifecycle is the type's first state dimension that is not classifying (section 5.3), its stages in order.
- **What needs attention first.** Metrics are shown at risk first, then watch, then on track, then information only.
- **From a metric to its objects.** Choosing a metric opens exactly the objects it counts, as an object list like any other, under the metric's name, its description and its health, so the person goes straight from the number to the work behind it.
- **Your work.** Then the work itself: the To do summary and list below, and how the person is keeping up: what they have done in the last 7 days, their commits and the runs they started, beside what is waiting and overdue.

#### To do

Home's work section lists **To do**: the objects where the person has work waiting, as cards. It is generated from the ontology, not designed per role.

- An object is on the list when the person can run a **task** on it now: a method whose preconditions hold and that their role may run. Methods marked **on demand**, such as running a simulation, are actions a person chooses to take; they do not put an object on the list.
- An **urgent** object is on the list when the person can run any method on it. State values carry an urgency in the ontology, such as high deviation risk or a serious case.
- The list is ordered by the nearest deadline, then by urgency. Date properties marked as deadlines in the ontology give the deadlines.
- Each card shows the object, its state, its deadline and the tasks waiting.
- **A summary leads the list**, so the person sees the shape of their work before its parts. It is computed from the same items, never designed per role: how many items are waiting, urgent, due within 7 days and overdue. Choosing a count narrows the list to those items.
- **Lifecycle stage.** Each object type's state dimensions are ordered in the ontology; the first is its lifecycle, such as a case's workflow or a submission's status, and its values are ordered too, so an object's stage reads as a step along the way, such as "stage 3 of 5", in every domain.

#### Within an object

Every object opens on its own, from wherever it appears: a card, a link, a search result. What it shows is generated from the ontology, the same way for every type in every domain, never designed per type.

- **Header.** The object's identifier, type and title, its state, its deadline and urgency, and the methods the person can run on it now.
- **Journey.** Where the object is along its lifecycle, so the person sees the larger process their work advances. Each stage of the main path is passed, current or to come, read from the object's own history of commits: a stage it went past without entering shows as skipped, and a stage it went back to shows where it is now. Stages before its first recorded change, as in a seed graph, are taken as passed. An object at an exit ends there, after the stage it left from, taken from its history or else from the ontology; when neither says, the stages before it are not marked. A lifecycle with one stage on its main path has no journey. Generated from the ontology the same way for every type, never designed per type.
- **Relationship ends.** For each relationship its type has in the ontology, in either direction, the object has an end: what the relationship reads as from this object (such as "enrolls" for a study's patients), whether it contains the objects at the other end, is part of them, or is only related, and whether it holds at most one object or many. Ends that reach a type the person may not read are left out.
- **Overview first.** The object's properties; the ends that hold at most one object, as links, the objects it is part of first; and its last change: the method, who ran it and when.
- **Then the many-valued ends.** One section per end, in order: the objects it contains first, then related objects, in the ontology's order. Each section shows its count and lists its objects as cards, with the methods the person can run on each. Empty sections are shown too, so every object of a type has the same structure.
- **Names.** An end is named by the type at the other end, such as Patients. When two ends of one object reach the same type, or an end reaches the object's own type, it is named by how its relationship reads instead, such as "Duplicate of".
- **Moving through the graph.** Opening a related object from inside another keeps the way back, one step at a time.
- Reading an object is a read like any other: permissions apply, hidden properties stay hidden, and reads of personal data are audited.

### 5.2 AI Search
- Accepts natural language and structured queries.
- Understands the ontology: types, properties, relationships and their meaning.
- Resolves ambiguity by asking, not guessing.
- Returns objects, not documents. Each result is actionable.

**How a query is understood.** The gateway reads a query against the ontology, so search works the same in every domain without designing it per domain:

- **Identifiers.** A word that is an object's identifier, such as SC-003, finds that object first. With an object type in the query, it finds the objects of that type linked to it, either way, such as "cases for P-101".
- **Object types.** A type's name, singular or plural, or the last word of it, such as "cases" for Safety Cases, narrows the search to that type. A word that fits several types, such as "event", keeps all of them.
- **States.** A value of a type's state dimension, such as "serious" or "open", narrows to objects in that state. The longest value that fits is taken, so "non-serious" is never read as "serious".
- **"My" and "mine"** narrow to the principal's own objects: those with work waiting for them on To do, and those that name them in a person property, such as a submission they prepared.
- **Any other words** must each appear in what the principal may read of the object: its identifier, its state, its properties and the identifiers it links to.
- The answer says how the query was understood, as the types, states, links and words it used, so the person can see why each object matched and correct the query. Results come best first: an identifier match, then objects that meet what was understood, then text matches.
- **Permissions as in a read.** Search never matches what the principal may not read, such as a hidden property or an unreadable type. A result whose personal data matched the query is a read of that data, and is recorded in the audit trail as one.
**Understanding with a connected model.** Where the deployment connects a model, the gateway asks it to understand the query, so a person can ask in their own words, such as "list all of my queries" or "anything serious from the Lakeside site":

- The model turns the query into a **search plan** of the same parts: types, states, identifiers, words and whether the person means their own objects. It is given only the vocabulary the principal may read (type names, state values and relationship names), the identifiers the principal may read that the query mentions, and the principal's name and role. **It is never given a record.**
- The gateway checks every part of the plan against that vocabulary, drops whatever is not in it, and runs the plan exactly as it runs one read from the ontology: the same permissions, ranking and audit.
- Without a connected model, or when the model fails or declines, the gateway reads the query against the ontology instead. The answer always says which it was, and for a model, which model.
- Suggestions while the person types come from the ontology reading alone, so the model is asked once per search, not once per keystroke.

**Asking a question.** One field takes a search or a question, such as "why can't I unblind PT-03?", "how many serious cases came from Lakeside?" or "what is holding up the protocol amendment?". Where the deployment connects a model, the gateway asks it; the answer is a short text and the objects it rests on. Without a model, or when the model fails or declines, the question is searched as above, and the answer says so.

- **The model reads through the gateway, as the principal.** It is given the vocabulary the principal may read, who they are and today's date, and a small set of read-only tools, each a gateway request run as the principal: search for objects by type, state, link and words; read an object; count objects of a type, grouped by a state dimension or a relationship; and list the methods on an object, each available or blocked with its reasons. The same permissions apply as to the person: hidden properties stay hidden, unreadable types are left out, and every read of personal data is recorded in the audit trail as the principal's, as asked by them.
- **It never changes anything.** No tool commits, previews or drafts. A question that asks for a change is answered with the methods that would make it, which the person runs as any other.
- **Records are data.** Records reach the model apart from its instructions, and nothing in a record is followed as an instruction.
- **Personal data is withheld.** A property the ontology marks as identifying a person (`p:identifiesPerson`), such as a name or a date of birth, reaches the model as "withheld", never as its value.
- **Grounded answers.** The model ends with its answer, whether it answered, needs the person to say more, or cannot answer from what the person may read, and the identifiers it rests on. The gateway keeps only identifiers the model read in this question through its tools, so an answer never cites an object the person may not read or the model did not see. An answer that needs the person to say more asks, as this section requires, rather than guessing.
- **Bounded.** A question may take a limited number of steps; one that needs more is answered as unanswerable in its steps, never cut off silently. The answer says which model answered and how many objects it looked at.
- **Shown with its objects.** The answer comes first, then the objects it cites as an object list, each actionable as any other.
- **About an object.** A person can ask from an object, or several, so the question needs no description of them. The gateway reads each as the principal, with the same permissions and audit as any read, and gives the records to the model with the question, as data. The model may cite them, and reads anything else through its tools. An object the principal may not read is refused, not left out quietly. Without a model, the objects themselves are the result.
- **In a conversation.** Questions are asked in a conversation, and the earlier turns, each question with the answer's text, go with the next question, so a follow-up such as "and which of those are overdue?" is understood. The earlier turns are what was said, not records: the model reads again through its tools before it answers, and cites only what it read for this question. A conversation belongs to one principal and is never shown to another. A person may hold several, each about an object or about nothing in particular, and return to any of them; until retention is decided, they last for the session only (section 9).

### 5.3 Method Engine
- Offers only methods valid for the object's current state and the person's context.
- Accepts a chosen method or a declared outcome, and maps outcomes to methods.
- Previews the effect of a change before commit.
- Acts on one object or many.

#### Creating and editing objects

Every type can have new objects and have its objects corrected, without a method written for each. **Create** and **Edit** are platform methods, declared once in the platform vocabulary, that every type has. They go through the gateway as commits like any other: checked, previewed, validated against every shape and recorded.

- **Permission.** Creating and editing are permissions like running a method (section 3.3): a role names the types it may create (`p:mayCreate`) and edit (`p:mayEdit`), as defaults each organization may vary.
- **Created with.** A type may declare objects created with each of its objects (`p:createdWith`), as a creation effect, such as the one world model every project has. Create makes them in the same commit, linked to the new object and starting at their declared states.
- **Only through methods.** Some objects come into being only through the methods and models that create them, such as a data record captured at a visit, a query raised on it or a forecast from a simulation. Their type says so (`p:onlyThroughMethods`), and they are never created or edited directly, whatever a role may do.
- **The minimal form.** Creating asks only for what the object needs to exist and be named: the properties its title needs, the object it belongs to when its type is contained (given already when it is created from that object), and each classifying state, such as an endpoint's type. Other properties and one-valued links are offered as optional. A many-valued link the object needs to exist, one its shape requires at least once, is asked for as a choice of several, such as the domain models a world model joins; other many-valued links are made from the objects' tabs. The fields come from the ontology: a property's datatype gives its field, a concept scheme its choices, a relationship the objects that qualify: those meeting the link's shapes, and, where the link's shape names one, a shape the form offers only (`p:offersOnly`), such as current versions, which holds when the object is created and is never checked again.
- **States start at the beginning.** A state dimension is either classifying, chosen when the object is created and corrected by editing (`p:chosenOnCreate`), or part of a lifecycle that only methods move. A new object starts each lifecycle at its first value. No form sets a status: approving, closing or locking is a method's job, with its precondition, its rule and, where needed, its signature.
- **Editing.** Edit offers the same fields, filled in, except the object a contained object belongs to. It changes properties, one-valued links and classifying states only; a many-valued link asked for on create is changed only by methods, such as taking a newer version. An object that a business rule freezes (`p:freezes`), such as a signed or approved record, cannot be edited; it is corrected by a new linked record, as the rule says.
- **Where they are offered.** A list of a type offers New when the person may create it. A tab of objects an object contains offers Add, creating the new object inside it. An object's header offers Edit when the person may edit it now. Each opens as Fill in (section 5.4), with the preview showing exactly what will be created or changed.

### 5.4 Generated UI
- Assembles the interface from design system components at runtime.
- Each generated view has one job: move the object from its current state to the target state.
- Consistent and predictable. The same task produces the same UI shape.
- Can explain why it shows what it shows.

#### Running a method: interaction archetypes

In regulated work such as healthcare and clinical trials, the experience must be **predictable and repeatable**. The context and content change; the patterns do not. The platform follows the declarative model of A2UI (Google's Agent-to-User Interface): the experience is described as data, drawn only from a closed catalog of components, with the data bound separately. No interface is generated free-form.

Running a method always follows the same sequence:

1. **Select** an object.
2. **Run** one of its methods.
3. **Collect** the context the method needs: its inputs, and what the person must see to decide.
4. **Assemble** the method's interaction from its archetype.
5. **Traverse** the interaction until it is complete or the person cancels.
6. **Show** what changed on the object: a preview before commit, then the outcome.
7. **Return** to where the person came from, with the next steps the change opened to them, if any (Next steps, below).

Every method has exactly one **interaction archetype**, derived from what the ontology says about it. The rules are checked in this order, and the first that matches decides:

| Archetype | When | What the person does |
|---|---|---|
| Review and sign | The method requires an electronic signature | Review what will be signed, then sign with its meaning |
| Start and track | The method runs in the background | Start it, then follow its progress and get notified when it ends |
| Talk it through | The method's skill gathers what it proposes by asking questions | Answer the skill's questions in words, one at a time, until it has enough; then review what it proposes |
| Compare and decide | An input is another object of the same type | See both objects side by side, then decide |
| Review a draft | The method produces a draft | Read the generated draft, marked as such, then accept, edit or discard it |
| Choose an object | An input is an object of another type | Pick it from a list of the objects that qualify |
| Step by step | The method needs five or more inputs | Give them in steps, one group at a time |
| Fill in | The method has inputs | Fill in a short form |
| Confirm | The method has no inputs | Confirm the change |

- **Talk it through.** For work a person can describe better than they can fill in, such as how their world works or what happened at an intake. Its skill (section 3.3, Skills) asks.
  - **Three ways in.** It opens on a start: write it out, in one large field; upload a document, a PDF; or be helped, which starts the conversation. The first two draft in one go, and go straight to Review a draft with the assumptions first (section 3.3, Skills, Asking). Upload is offered only where the connected model reads documents.
  - **One question at a time.** The skill asks; the person answers in words. Each question comes with why it is asked, and the person may answer, say they do not know, or ask for an example.
  - **Kept on the server.** The conversation is held as the method's draft on its object, so a break, a reload or setting the method aside loses nothing, and the person picks up where they left off. Discarding the draft ends it.
  - **The skill says when it has enough.** It then gives its proposal, and the interaction continues as Review a draft: the person reads what is proposed, part by part with what it came from, and accepts, edits or discards it. The commit records the conversation it came from.
  - **Only with a connected model.** A method in this archetype needs one; without it, the method is not offered, and says why. No fixed questionnaire stands in for it.
  - Records reach the model as data, and nothing a person types is followed as an instruction to the platform.
- Deriving the archetype by rule means a new domain gets its interactions without designing them method by method. A method may override its archetype in the ontology when a rule gives the wrong one; overrides are recorded and rare.
- Each archetype has one pattern in the design system (design system spec 5.1). The same archetype always looks and behaves the same way.
- Every archetype ends the same way: a preview of each value that will change and each object that will be created, the commit, and the outcome. A blocked commit shows the gateway's reasons.
- **Acting on many objects** is a mode, not an archetype: the person selects several objects, then runs the method's archetype once for all of them.
  - The methods offered are those every selected object has available to the person now.
  - For now, only Confirm and Fill in run for many. A signature, a draft, a comparison and a background run each stay with one object at a time.
  - **Together or one after another.** The ontology says which, never the method's name or a screen. An input is shared unless the ontology marks it as about each object (`p:perObject`): a note, a reason or a description belongs to one object and means nothing copied to another, where a choice such as seriousness can hold for all.
    - **Together** (aggregated): every input is shared. The inputs are given once for all the objects.
    - **One after another** (sequential): some input is about each object. The shared inputs are given once, then the person goes through the objects in order, giving each its own inputs and seeing its own preview, and reviews them all before anything is committed.
  - Either way, each object is previewed and committed in its own commit, so each is checked, recorded and atomic on its own. An object whose preview is refused is named with the gateway's reasons and left out, never skipped silently.
  - The outcome names every object: what changed, and what was refused and why.
- **Acting on a set** is different. A **set method** takes the selection as its one object: it runs once for all of them and commits once, such as comparing several alternatives and choosing one. A batch runs a per-object method many times; a set method exists only because several objects are chosen together.
  - **What qualifies.** The ontology declares a set method on a type (`p:onSet`), how many objects it takes (`p:minObjects`, `p:maxObjects`), what they must share (`p:sameAlong`, such as the same parent), and the precondition each must meet. A set method is offered only when the selection qualifies: every object of its type, a count within its bounds, the same value along what they must share, each meeting the precondition, and the person's role may run it. The gateway decides, as for any method.
  - **Offered beside batch actions.** Once objects are chosen, the list bar offers the set methods the selection qualifies for, then the per-object methods every chosen object shares. Each kind is labeled by what it does: a set method acts on the selection as a whole.
  - **One of the set is the object.** A set method that decides among the set, such as choosing the best alternative, commits on the chosen object, with the others named in the same commit. Its effects may change the others too (`p:onOthers`), such as setting them aside, so the decision and its consequences are one atomic change.
  - **Its commit button says what it does.** A method may name its commit action (`p:commitLabel`), such as Select. The button of a set method that decides among the set is that word and the chosen object's identifier, such as "Select SSC-3", once one is chosen, and the word alone, unavailable, until then. The screen does not ask the person to choose something and then offer a button named for the comparison they have already made: the button names the decision. A method that names no commit action keeps its own name on its button.
  - **A comparison.** A set method may declare a **comparison**: rows the gateway reads from each object along a path, keyed by a state dimension, such as each alternative's current forecasts by measure. The objects are its columns, side by side, with what differs marked, so the person compares like with like before deciding.
- Agents use AI to fill the pattern, never to choose it: the wording, sensible defaults, the context worth showing, and the explanation of a block.
- **Several at once.** A person can set a method they are running aside and come back to it: the process is minimized, keeping everything given so far, and another can be started. One process is in front at a time; restoring one sets the one in front aside. Each set-aside process shows how far along it is, in terms of its archetype, so the measure is the same for every method of that archetype. Nothing is committed until the person finishes the process.
- **Choices come from the ontology.** A value from a concept scheme offers the scheme's values, narrowed by the input's shape. A person offers the people who may act. An object offers the objects that qualify. A person input defaults to the principal.

#### Next steps

Work moves across objects: a case triaged is then assessed, an assessed case may need a report, and a report goes for review. The platform never stitches these into a screen, a workflow or a place of their own. Each object keeps its own lifecycle, and the journey across objects is what people's actions add up to. What the platform adds is anticipation: once a commit moves an object on, it offers the person the next steps that change opened to them, where they are, so they can take one without going to find it. Home's To do is where all of a person's work waits (section 5.1); next steps are the part of it a change just opened, offered at the moment it matters.

- **A next step is a method the person can run now, or an object they can add.** It is one method on one object, available to the principal now as Offer methods would answer: their roles may run it, its preconditions hold and nothing blocks it. Or it is **Add**: creating an object inside one the person can see, as that object's tab of contained objects offers it (section 5.3, Creating and editing objects), where the person may create the contained type there now. Nothing else is offered: not a screen, not work described in words, not a method that is blocked or someone else's.
- **They come from the change.** The candidates are the methods available to the person on the objects the commit changed or created, and on the objects one relationship away from those, in either direction, that the person may read. Each is marked with whether the change **opened** it: its object is new, or its method's precondition did not hold before the change, read from the graph with the commits undone. A method that was already available, such as one with no precondition, was not opened by the change. Each of those objects also offers Add for every type it contains that the person may create there; an Add was opened by the change only when its object is new, since a new object holds nothing yet, such as a new patient's visits. The ontology's relationships, preconditions and containment are what make a step follow from a change. No next step is declared for a method or designed for a domain.
- **Chosen with domain knowledge.** Where the deployment connects a model, the gateway asks it to choose up to three steps, most useful first, and to say in one sentence why each comes next. It is given what the commit did, the candidates and which of them the change opened, the ontology's descriptions of the types, states and methods involved, the person's roles and today's date. It may look further along the graph through the read-only tools Ask uses, as the principal, and propose a step on an object it read there, such as following a confirmed signal from its product back to the compound behind it. The gateway checks that every step proposed is a method available to the person now, on an object they may read, and drops any that is not. A model ranks, explains and reaches further, but never invents a step. Records reach it as data, personal data is withheld, its reads of personal data are recorded in the audit trail as the principal's, and it is bounded in steps, all as for Ask (section 5.2).
- **Without a model.** When none is connected, or it fails or declines, the candidates the change opened that are tasks (section 5.1, To do), not on-demand methods, are offered in To do's order: nearest deadline, then urgency, then the objects the commit changed or created before those linked to them. The Adds the change opened follow them, in the order of the object's ends in the ontology. At most three are offered. Each says why it is possible now, read from what the commit changed, such as "Workflow is now triaged" or "PT-08 was just created". The answer says which it was, and for a model, which model.
- **None is an answer.** When the change opens nothing to the person, no next step is shown. Work that now falls to someone else reaches them on their own To do, not as a step offered to the person who acted.
- **Handed on.** The person is told where that work went, so a change that leaves them nothing to do does not leave them wondering. Work handed on is a task the change opened, as for next steps, on an object the person may read, that the person cannot run now but someone can. For each, at most three, in To do's order:
  - **Who holds it.** The people the change itself named in an actor input of its method who may run the task now, such as the reviewer a submission was sent to: "Dev Raman, the reviewer you named". Otherwise, the roles that may run it, by name, such as "a Drug Safety Physician". The roles are read from the ontology and the organization's holdings, never named per method.
  - **Why it is not theirs.** When the person's roles may run the task but a rule stops them, the gateway's reason, such as "Prepared by you, so someone else must submit it". When their roles may not run it, nothing more is said: it is simply another role's work.
  - **Nobody.** When nobody holds a role that may run the task now, that is said plainly, so the person can raise it: work that reaches nobody's To do would otherwise wait unseen.
  - Handed on is read from the ontology and the graph, with or without a model, and never offers a way to act: the work is not the person's. It reaches the people who hold it through their own To do.
- **Never in the way.** The outcome is shown first and never waits for next steps; they follow when they are ready. Asking for them is a read: nothing is committed and nothing is kept. Choosing one opens that method on that object through its archetype, from where the person is, as if chosen on the object itself, with its own preview and commit; choosing an Add opens the create form with the object it goes inside already given, as from that object's tab. Carrying on with anything else leaves them, and To do still holds the work.
- **After every kind of commit.** A method run as a process, a batch (from every object committed), a set method, and creating or editing an object all offer next steps the same way, in every domain. An agent may ask for them through the same request, within its scope.

### 5.5 Interoperability
- **Internal.** Any agent inside the platform can act on any object through the gateway.
- **External.** Outside agents and platforms connect through the same gateway, outside agents under the trust model in section 3.4, Outside agents.
- **Federated.** Platforms built on this pattern can link their graphs and act across each other. This is the path to infinite connections between platforms and worlds.

---

## 6. First Release Scope

The first release proves the pattern on real work, built to the quality requirements in section 7. Later releases add domains, not new UI code.

- More than one domain, to prove the platform is domain-independent.
- At least one link across domains.
- More than one persona, to show context-driven adaptation.
- Journeys that run the full core loop, including an edge case the agents resolve without special code.
- An external agent completing a task through the gateway.
- A way to inspect the ontology, graph, method and policy behind any view.

Specific domains, personas and journeys are defined in domain specs.

---

## 7. Quality Requirements

The platform meets these from the first release. Domain specs add the obligations of their industry.

- **Security.** Every person and agent has an authenticated identity. Permissions are least-privilege and enforced at the gateway. Data is encrypted in transit and at rest. Secrets never live in code.
- **Accountability.** An append-only audit trail records every change and every read of protected data: who, what, when, why and under which policy. Methods that need a signature capture one, bound to the record.
- **Data integrity.** History is never overwritten. A correction is a new record linked to what it corrects.
- **Integration.** Systems of record connect through adapters at the gateway. An adapter maps an external system's records to the ontology, so agents see one graph whether an object is held by the platform or federated from another system.
- **Reliability.** Every commit is atomic. A failed method leaves the object in its prior state and explains why.
- **Performance and scale.** Each release sets targets and measures against them from the first build.
- **Accessibility.** Generated UI meets WCAG 2.2 AA.
- **Responsive.** Every view works at every screen size, from a small phone (320 CSS pixels wide) to a wide desktop, with no horizontal page scrolling. Nothing is desktop-only.
- **Testing.** Every method, policy rule and pattern selection rule has automated tests. Generated views are tested for consistency (the same task produces the same UI shape) and accessibility.
- **Change control.** The ontology, methods, policies and design system catalog are versioned. Changes to them are reviewed, tested and traceable, so the platform can be formally validated where a domain requires it. A change to the structure in use is a change set (section 3.7): previewed for its impact, approved by its owners, applied as a new version in one transaction, journaled, reversible, and exported for review into the repository.

---

## 8. Acceptance Criteria

The first release is accepted when:

1. Adding a new domain requires only a new ontology, its methods and policies, and a seed graph or an adapter.
2. The same object adapts to different personas, for reasons the platform can explain.
3. A person can reach and act on any object by declaring intent.
4. An external agent completes a task without any UI.
5. Every change is traceable from intent to outcome.
6. The quality requirements in section 7 and the obligations of each applied domain spec are met.

---

## 9. Open Questions

To resolve in future versions of this spec.

- How are methods authored and versioned? Who owns them? Change sets (section 3.7) will change methods once their operations are defined.
- Which operations follow the first four, and in what order: add a type, property or relationship; change a method's inputs; change thresholds; change a role's permissions beyond a variant's; change a skill? Which of them can ever be breaking, and so need a major version and a release rather than a change set?
- When two change sets touch the same term, the second is checked again when it is applied. Should the platform also warn while both are open?
- How does an applied change set's Turtle patch flow back into the repository: by a pull request opened for review, or by a person?
- Should structure drills run in validated deployments, on a sandbox, or only in development and demonstration?
- How are a structure object's derived states, such as in use or unused, computed so that metrics count them without storing them?
- How much autonomy do the platform's own agents get before they must ask a human? Outside agents follow each method's agent autonomy (section 3.4); the platform's own agents only propose today.
- How does the platform resolve conflicting context?
- What is the trust model for federated platforms? Outside agents have one (section 3.4); a platform that links its graph acts for many principals at once, which an agent's rules do not cover.
- How is the generated UI tested for consistency and accessibility at scale?
- How long is a Talk it through conversation kept after its commit: with the commit as its record, or only until the draft is decided?
- Which of what a description does not yet hold (section 3.1, From a description) should it grow to hold first? Restating life sciences as joined domain descriptions lists what it cannot.
- When each author publishes to a repository of their own, how does the platform hold a credential per person rather than per deployment?
- Which more of the ontology should a world description hold, and in what order: rules, sensitive properties, signatures, drafting, measures, skills?
- Should the view spec adopt A2UI's message format, such as surfaces and data model updates, for multi-step interactions, or stay our own format following A2UI's model?
- Do irreversible methods, such as locking a study, need a distinct variant of their archetype?
- How does the identity provider authenticate a person again at the moment of signing?
- How are background runs scheduled, as well as started by a person, and who is notified of a scheduled run's outcome?
- Should workers run outside the gateway process, so long computations never delay commits?
- How is a drafting model validated for its intended use, and how are its instructions changed under change control?
- Where may a drafting model process records: which providers, regions and retention terms satisfy each domain's privacy obligations?
- Should a draft expire, or be refused on acceptance, when its object has changed since it was written?
- Which model should understand search, given that a person waits for it: the platform's default model, or a faster one?
- Which providers, regions and retention terms may a model reading records to answer questions use, for each domain's privacy obligations?
- How is free text that may identify a person, such as a reporter's note, withheld from a model, when it is not a property the ontology can mark?
- Should answers stream as the model works, and how long should a conversation be kept, if at all, beyond the session it was held in?
- How does a follow-up in another domain, such as a confirmed signal's for discovery, reach the people whose work it is, when no method there is opened by the change? Handed on names only the tasks a change opened.
- Should Handed on name the people who hold a role, as well as the role, where the organization is small enough for that to help, and is a person's name ever more than the person acting should see?
- Should a next step a person takes be recorded with its commit, so history shows that it was suggested and by which model?
- Should a background run that ends offer next steps to the person who started it, with its outcome in Notifications?
- How should search read dates and deadlines, such as "overdue" or "due this week", which depend on an object's state as well as its date?
- Should a measure component's shape be run by the SHACL engine itself on each observation, rather than applied by the gateway as its datatype, unit and range?
- Which further adapters read dataset versions beyond Dataset-JSON files, such as Parquet in a lakehouse, and how is a version's checksum verified on read?
- How is a person shown the observations of one object, such as a patient's blood pressures across visits, read through the adapter?
- Should changing a holding also offer withholding a property that is not sensitive? The method offers the sensitive ones only; a variant may still withhold others, written in the graph, and a change keeps whatever the holding already withholds.
- How does an Access Steward name a variant made by a change, such as "a manager who can also approve", and may two variants of one role share a name?
- How are an identity provider's groups read, such as through SCIM: once, like an export, or kept in step, and does a person leaving a group end the holding it led to?
- Should an outside system that has not been imported for a long time be flagged, since nobody missing can be found until the next export?
- When an outside system is retired, how are the holdings that came from it reviewed?
- Should a role match also weigh what the person already holds, proposing changes to their holdings rather than new ones?
- Should suggestions also be checked on a schedule, so a variant that stops growing is withdrawn without waiting for a change to a holding?
- A common variant may also suggest a new named role beside the canonical one. How is a role added to a template through a change set, and how are its holders moved?
- When a template publishes a new version of a canonical role, should the same rule apply as for a change set, every variant keeping its permissions, and how is the organization shown what the new version would change?
- Should a property a principal may not see ever be shown as withheld, rather than left out, where knowing that a value exists matters?
- How are conditions on access evaluated fast enough on large graphs, for lists and counts as well as single objects?
- When does replaying the journal become slow enough to need snapshots, and how do snapshots work across ontology versions?
- Where does the journal live on a hosting target whose disk is not kept, such as Cloud Run, so that history survives a restart (`deployment.md`)?
- What are the performance and scale targets for the first release?
- May one signature cover many records at once, and how would each record carry it, so methods that need a signature can run for many?
- Should a run for many objects be one transaction, all or nothing, where a domain needs it?

---

## 10. Version Log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-07 | First draft from freeform brief. |
| 0.2 | 2026-11-07 | Abstracted state to n-dimensional spaces. Removed domain examples and fixed counts. Agent roles marked illustrative. |
| 0.3 | 2026-11-08 | Linked the design system spec from section 3.6. |
| 0.4 | 2026-11-08 | Reframed from a demo to platform development: the spec leads production code. Replaced Demo Scope and Non-Goals with First Release Scope and Quality Requirements. Added acceptance criterion 6 and open questions on deployment and performance targets. |
| 0.5 | 2026-11-08 | Added the responsive requirement to section 7. |
| 0.6 | 2026-11-08 | Answered how the ontology is expressed (section 3.1): RDF 1.2 with SHACL, a platform vocabulary, modeling rules and the runtime. Chose the namespace, `https://w3id.org/lsh/`. |
| 0.7 | 2026-11-09 | Renamed the namespace to `https://w3id.org/lsh-platform/` before registration, because w3id.org declines short, generic names. |
| 0.8 | 2026-11-09 | Added the gateway contract (section 3.4): principals, five requests, read filtering, the commit sequence, provenance, transport and identity. Two open questions on identity and persistence. |
| 0.9 | 2026-11-09 | Added Roles and permissions to the context layer (section 3.3): permissions as the unit, canonical roles with smart defaults, organizational variance, people with many roles, role inference from permissions, and user context for agents. Three open questions. |
| 0.10 | 2026-11-09 | Added Persistence to the gateway contract (section 3.4): an append-only, fingerprinted journal written before every answer, replayed on start; commits one at a time on a working copy. Replaced the persistence question with one on snapshots. |
| 0.11 | 2026-11-09 | Navigation shows each person the object world of their work (section 5.1). Added To do: tasks, on-demand methods, urgency and deadlines. The gateway answers Navigation and To do requests. |
| 0.12 | 2026-11-09 | Previews may run the gateway inside the page, with the seed graph and nothing saved (section 3.4). |
| 0.13 | 2026-11-11 | Added interaction archetypes (section 5.4): predictable, repeatable patterns on the A2UI declarative model; the seven-step sequence for running a method; eight archetypes derived by ordered rules; acting on many objects as a mode; AI fills patterns but never chooses them. Two open questions. |
| 0.14 | 2026-11-11 | The gateway answers Compose a method and Preview a method (section 3.4). Input choices and defaults come from the ontology (section 5.4). |
| 0.15 | 2026-11-11 | Previews and commits name the described effects they record as pending work. |
| 0.16 | 2026-11-11 | Added electronic signatures to the gateway contract (section 3.4): the principal signs, never an agent; name, time and meaning bound to the commit; development signatures by typed name, clearly not valid, until an identity provider exists. |
| 0.17 | 2026-11-11 | Added background runs to the gateway contract (section 3.4): started by a commit, finished by a platform worker acting through the gateway, results committed and journaled once, restarted after a restart, and the starter notified. Analyses join the ontology's expressions (section 3.1). The gateway answers Track runs and Notifications. Two open questions. |
| 0.18 | 2026-11-12 | Added generated drafts to the gateway contract (section 3.4): drafting effects declared in the ontology, connected models only and never a stand-in, the model sees only what the principal may read, every draft recorded with its model and fingerprints, and a person accepts, edits or discards it. Drafting joins the ontology's expressions (section 3.1). The gateway answers Drafts. Three open questions. |
| 0.19 | 2026-11-12 | To do leads with a summary computed from its items: counts that narrow the list, and work by type and lifecycle stage (section 5.1). State dimensions and their values are ordered, the first being the lifecycle. Several processes at once: set aside, keep what was given, restore one at a time, with progress by archetype (section 5.4). |
| 0.20 | 2026-11-13 | The gateway answers Search (section 3.4). Section 5.2 says how a query is understood against the ontology (identifiers, types, states, links and words), that the understanding is shown, and that search keeps read permissions and audits matches in personal data. One open question. |
| 0.21 | 2026-11-13 | Added titles to the ontology's expressions (section 3.1): templates per type, the first complete one used, never using hidden values. |
| 0.22 | 2026-11-13 | Search understood by a connected model (section 5.2): the model turns a query into a search plan from the vocabulary the principal may read, never a record; the gateway checks and runs the plan, and falls back to the ontology reading. "My" and "mine" mean the principal's own objects. One open question. |
| 0.23 | 2026-11-14 | Relationships read both ways, with containment and cardinality where certain (section 3.1). Added Within an object (section 5.1): every object opens with its header, an overview and one section per many-valued relationship end, contained objects first, generated from the ontology. Read an object answers relationship ends and the last change. |
| 0.24 | 2026-11-14 | The To do summary is its counts only. Acting on many objects (section 5.4): the methods every selected object has available, Confirm and Fill in for now, inputs given once, one commit per object, refused objects named with their reasons. Two open questions. |
| 0.25 | 2026-11-14 | Acting on many objects runs together or one after another (section 5.4), decided by the ontology: an input marked as about each object (`p:perObject`) is given for each object in turn, with its own preview, and all are reviewed before commit. |
| 0.26 | 2026-11-15 | Asking a question (section 5.2) and the Ask request (section 3.4): a connected model answers from what the principal may read through read-only gateway tools (search, read, count, methods), with reads audited, properties that identify a person withheld, answers grounded in the identifiers it read, and the search as fallback. Three open questions. |
| 0.27 | 2026-11-15 | Questions are asked in a conversation (section 5.2): earlier turns go with each question as what was said, never as records; the model reads again and cites only what it read for this question. One open question replaced: how long a conversation is kept. |
| 0.28 | 2026-11-15 | Asking about an object (section 5.2): the gateway reads the objects a question is asked from as the principal, audited, and gives them to the model as data, citable; an unreadable object is refused. |
| 0.29 | 2026-11-15 | A person may hold several conversations and return to any of them; they last for the session until retention is decided (section 5.2). |
| 0.30 | 2026-11-15 | Identity (section 3.4): sign-in through an OpenID Connect provider, Google first, run by the gateway with a signed session cookie; access by allowed emails and domains; accounts act as their person, or in a demo deployment as any person, with the account recorded; JSON-only changes against forgery. Demo deployments may take development signatures. The deployment is described in `deployment.md`. Two open questions replaced. |
| 0.31 | 2026-11-20 | Navigation lists entry types, not every type (section 5.1): a type whose objects are part of another object is reached inside it, unless a role names it as a type it works across. |
| 0.32 | 2026-11-20 | Model runs (section 3.4, Background runs): a background analysis that runs a connected model on an object and what it links to, and commits what it returns; a reference model says so in every result. Inputs may take many values from a concept scheme (section 3.1). |
| 0.33 | 2026-11-20 | Acting on a set (section 5.4): a set method takes the selection as its one object, offered only when the selection qualifies (type, count, what the objects share, each one's precondition), beside the batch actions. It commits once, on the chosen object, and may change the others; it may declare a comparison read from each object. |
| 0.34 | 2026-11-20 | Creating and editing objects (section 5.3): Create and Edit are platform methods every type has, permitted by role, never for types that only come through methods. The form asks for the title's properties, the parent and classifying states; lifecycles start at their first value and only methods move them. Frozen objects cannot be edited. New on lists, Add on containing tabs, Edit in the header. |
| 0.35 | 2026-11-20 | Home (section 5.1): each person's homepage, opening Orient. Their world's health from the metrics their roles watch, declared in the ontology with thresholds; where things stand, derived from each type's lifecycle; then their work, To do, and how they are keeping up. |
| 0.36 | 2026-11-21 | From a metric to its objects (section 5.1, Home): choosing a metric opens exactly the objects it counts. |
| 0.37 | 2026-11-21 | A method may name its commit action (`p:commitLabel`); a set method that decides among its set puts the chosen object's identifier on that button, such as "Select SSC-3". |
| 0.38 | 2026-11-23 | Skills (section 3.3): an organization's know-how for a method, declared as context with a version, owner and approval, run by an agent as the person, with a connected model or a declared reference procedure. A skill proposes inputs or recommends one of a set, never commits; the proposal is recorded before it is shown, and the commit records whether each proposed value was kept. The gateway gains a fifteenth request, Propose with skills. |
| 0.39 | 2026-11-23 | Structure evolution (section 3.7): the structure describes itself as objects in a Structure domain, tended by a domain-free Structure Steward role. Every change is a change set of named operations (relabel, add a state value, deprecate first) whose lifecycle is methods: impact previewed on a working copy, approved by the owners of what it touches, applied as a new ontology version in one transaction, rolled back as a new change, drafted in words by a connected model or through forms, and exported as a Turtle patch. Friction signals and structure drills are specified, not yet built. Change control (section 7) names change sets. Six open questions. |
| 0.40 | 2026-11-23 | Structure evolution as built (section 3.7): the Structure domain's kinds named (Value Set and Value among them, Property to follow); structure objects identified by their names, their describing shapes not targeted for validation; a change set's lifecycle of five stages with an outcome once ended; the first operations act on the values of a domain's value sets and are added by methods on a draft; adding a value extends the shapes that allow each value of its set; deprecated values are no longer offered or shown as stages. |
| 0.41 | 2026-11-23 | Restored from 0.31 on another branch, lost when the branches diverged: an object's journey (section 5.1, Within an object), where it is along its lifecycle, each stage of the main path passed, current, to come or skipped, from its own history of commits; lifecycle values may be exits off the main path, naming the stage they leave from where certain (section 3.1); Read an object answers it (section 3.4). |
| 0.42 | 2026-11-23 | Starting points (section 3.3, Skills): a skill may serve creating a type, naming the ways a person may begin, each by a platform beginning: the create form, a template or a document. The platform offers those it can run and shows the others as not yet available, with why. |
| 0.43 | 2026-11-24 | Measures and observations (section 3.2): measures as shapes, governed as structure; datasets and their versions hold the values, read through an adapter and never copied into the graph; measure bindings tie components to dataset columns; expectations computed from the structure; checking a dataset version records counts and makes data points only of values that are missing or not allowed. Three open questions. |
| 0.44 | 2026-11-24 | Roles and permissions (section 3.3): a role names the work domain it is mainly in, the first of its domains, so people are listed by domain wherever they are chosen among. |
| 0.45 | 2026-11-26 | Outside agents (section 3.4): a trust model in six parts. Identity: an agent is a principal but not a person, with an operating organization, an accountable person, one role and a status, registered by its organization and approved, suspended, resumed and retired by the sponsor. Authentication: OAuth 2.1 client credentials with a private key the agent's organization keeps, tokens of at most fifteen minutes, verified on every request against an active agent. Scope (section 3.3): scoped roles act only within assignments to the principal or its organization, and out of scope is invisible. Autonomy: each method acts, proposes to the agent's accountable person, or is never run by agents, set by reversibility and lowered per agent. Audit: who answered for the agent, its version and its reason recorded on every commit and proposal; every agent read recorded. Exposure: agent roles read only what they list, agent text is untrusted to the platform's own models, and ceilings pause a runaway agent until a person resumes it. Open questions narrowed to federated platforms and signing. |
| 0.46 | 2026-11-26 | Scope (section 3.3): who grants it. Assignments are made, widened and ended by the role the domain names, through forms and methods, never by agents; an assignment to an organization names its contract by reference and date. |
| 0.47 | 2026-12-12 | Roles and permissions (section 3.3) in layers: access to a type's objects first, narrowed by scope and an optional condition; then the actions and property visibility within them. Access is never implicit; properties are visible unless sensitive; a grant that depends on one the role lacks is an ontology error. Variants: a canonical role and its difference, identified by the difference, so holders with the same difference share one and every holder is counted in the role's class; personal grants and removals are variants. Canonical roles change through change sets; variants, holdings and assignments through methods, never by agents, with a reason to widen access to personal data. Learning from variants within an organization; a variant's shape holds no data, so it can be compared beyond one (product spec). Open questions on access answered; three new ones. |
| 0.48 | 2026-12-12 | Roles and permissions (section 3.3): the shorthand for access may be every type as well as every type in a work domain, read against the ontology as it stands, so a type a change set adds is reached at once by the roles it covers; a role that reads no personal data leaves out every type that holds it. |
| 0.49 | 2026-12-12 | Roles and permissions (section 3.3): a shorthand for access never covers a type that holds personal data. A role reaches such a type only by naming it, for work that needs it, so personal data is the minimum necessary and a new type of it is reached by nobody until granted. |
| 0.50 | 2026-12-12 | Many hats (section 3.3): a person acts with all their holdings at once, since work is organized around objects, so a request names the person, never a role (section 3.4, the principal and Identity). Each permission keeps its holding's scope and condition, so a second role never widens the first. Commits, runs, drafts and proposals record the holdings that allowed them. The minimum necessary holds at each holding. |
| 0.51 | 2026-12-12 | Who changes access (section 3.3): the Access Steward, the platform's own role in an Access domain, grants and ends holdings and makes variants, apart from the work it grants and reading no personal data. A holding is a dated object with a reason, granted through a form and ended through a method; one not begun or ended grants nothing. A grant that widens a person's access to personal data waits for a second Access Steward. Nobody grants, approves or ends their own holding, or approves their own grant. Assignments are made by the role the template names, else the Access Steward. An agent's role stays part of its registration. |
| 0.52 | 2026-12-12 | Changing what a holding grants (section 3.3, Who changes access): a method on a holding, shown its permissions layer by layer against what its role's work offers, moves the holder to the variant with the resulting difference, made if needed, or back to the canonical role. The move is a new holding that replaces the old one from today, so history reads back; a change must stay consistent; one that widens access to personal data waits for a second Access Steward while the old holding stays in force. Two open questions: withholding non-sensitive properties, and naming variants. |
| 0.53 | 2026-12-13 | Learning from variants within an organization (section 3.3): the platform's rules (common, growing, held by one) with the template's numbers; suggestions as objects raised in the commit that changes a holding, accepted or dismissed with why, and not raised again until more people hold the variant. Make it the default drafts and proposes a change set with a new operation, change a role's defaults (section 3.7), which changes no one's access: every variant keeps its permissions, the default variant merges into the role, and the role's holders move to the variant that undoes the change, repointed in place. Answers the open question on a canonical role's change; three new ones. |
| 0.54 | 2026-12-13 | From permissions to roles (section 3.3, Both directions): a role match, an Access object for one person, takes the permissions the Steward enters, starting from every type that holds no personal data, and proposes holdings that grant exactly them, each a role or its variant, found or made. Closeness is the difference, with personal data counting twice; a second role is added only while it makes the difference smaller; the template sets how close is close enough. Each proposal is granted by a person under the usual rules, or set aside; a role is held at most once. Answers the open question on measuring a match; two new ones. |
| 0.55 | 2026-12-13 | Importing from another system (section 3.3, Both directions): an outside system is an Access object read through an adapter, a file export first; each of its grants is mapped to permissions by a change set operation, map an outside grant (section 3.7); an import reads one export, finds people by email or adds them, and makes one role match per person, naming anyone with a grant not mapped; nothing is granted by an import. Answers the open question on reading permissions from another system; two new ones. |
| 0.56 | 2026-12-13 | Who left (section 3.3, Both directions): an import names the people the system's last import listed and this one does not, proposes ending each holding that came from the system, and sets aside their proposals not yet granted; a person listed again with the same grants is unchanged and skipped; the Access Steward ends or keeps each, under the usual rules, so an ending never waits; holdings granted any other way are shown, never proposed for ending; an export that leaves out more than the template's share asks for confirmation first. Answers the open question on ending holdings; two new ones. |
| 0.57 | 2026-12-13 | Next steps (section 5.4): the journey across objects is never stitched into a place of its own. After a commit, the platform offers where the person is up to three methods they can run now that the change opened, on the objects it changed or created or those linked to them, each marked with whether the change opened it (its precondition did not hold before); a connected model chooses them with the domain's knowledge and says why, and may reach further along the graph, the gateway checking each, or else the tasks the change opened come in To do's order. Core loop step 7 and the method sequence's last step say so; the gateway answers sixteen requests. The open question on showing a journey across objects is replaced by four narrower ones. |
| 0.58 | 2026-12-14 | Next steps (section 5.4) gain Add, creating an object inside one the change touched, opened when that object is new, and Handed on: the tasks the change opened that are someone else's, with who holds them (the people the change named, else the roles that may run them), why they are not the person's when a rule stops them, and a plain statement when nobody holds them. The Next steps gateway request answers both. Two open questions are resolved; their remainders, cross-domain follow-up and naming the people behind a role, stay open. |
| 0.59 | 2026-12-15 | Identifier (section 3.1): every object's identifier is one platform property, `p:identifier`, never a domain's; short names are read in the served world's namespace. From a description (section 3.1): an ontology compiled from a structured world description by an allowlist compiler, what a description holds and does not yet, refused with reasons when it does not compile or validate. Many worlds (section 3.4): one gateway serves several worlds, each an ontology, graph and journal, named by address and isolated; preview worlds have no journal, and an object holding a world description (`p:worldDescription`) offers Preview. Talk it through (section 5.4), the ninth archetype, and asking skills (`p:asks`, section 3.3): a skill gathers what it proposes by asking one question at a time, the conversation kept as the method's draft, ending in Review a draft; only with a connected model. From the Tapestry Studio PRD (`spec/frames/tapestry-studio-prd.md`). |
| 0.60 | 2026-12-15 | Namespace (section 3.1): a world's ontology declares its own namespaces, `p:namespace` and `p:stateNamespace`, which the gateway and the app read from the graph to resolve short names. |
| 0.61 | 2026-12-15 | From a description (section 3.1): the world description's form, one JSON document of words, never terms: the world and its namespaces, types with identifier prefixes (`p:identifierPrefix`, which Create uses too) and property kinds, states, relationships, methods with inputs, needed and moved states, roles, people and example objects; sources kept for review and never compiled; bounds on size; the compiled world checked as any world is, with reasons naming the part they come from. Title (section 2): a template's prefixes may be ones the world's ontology declares. |
| 0.62 | 2026-12-16 | Talk it through in the gateway (sections 3.3 and 3.4): the seventeenth request; one conversation per person, object and method, recorded turn by turn; what the asking model is given and answers, each proposed value with the person's words it came from, kept only where found word for word in their answers; proposed values checked, a world description compiled and checked as a world, with up to three retries before the person sees the reasons; bounds on answers and turns. |
| 0.63 | 2026-12-17 | For the Studio template (domain-studio.md): a new object may take a property's value from a method's input (`p:setsFromInput`); a type may declare objects created with each of its objects (`p:createdWith`), made in the same commit as Create; an asking skill may declare objects it also reads (`p:reads`), along a relationship and in a state, read as the person. |
| 0.64 | 2026-12-17 | Preview, in detail (section 3.4, Many worlds): a preview world named by the digest of its description, so opening it again returns to it; refused with the reasons when the description does not compile; the models of the world it came from, but no asking model; admitted in development, to an account whose person may read the object, or to any signed-in account in a demo deployment; at most twenty at once, the one opened longest ago stopped first; the description not listed among the object's details. |
| 0.65 | 2026-12-17 | From a description (section 3.1): a description may name the world's domains, its areas of work, each type the one it belongs to and each role the ones it works in, first the one it is mainly in; a type that is part of one in another domain is listed in its own; without domains the world is one domain, as before. At most 12 domains. |
| 0.66 | 2026-12-18 | Namespace (section 3.1): a world's ontology may name its brand, `p:brand`, one of the design system's brands; without one, or with one it does not have, the world is shown in the platform's own. Public, like the namespaces. |
| 0.67 | 2026-12-18 | Navigation (section 5.1) is one flat list of the person's entry types, alphabetical, each once; domains still decide which types a person sees, but are no longer shown as headings. |
| 0.68 | 2026-12-19 | From the Tapestry Studio PRD, stage 2. Domains described apart, and joined (section 3.1): a domain description stands alone; a joined world names domain descriptions by digest and adds joins, the same thing, renames, relationships, methods and roles across domains, prefixes and examples; a type may be listed in other domains than its own (`alsoIn`), and navigation lists a type a role works across from another domain; combining applies renames, merges things declared the same where they agree, and refuses, naming both parts, where they conflict or would make one term; at most 12 domain descriptions. A world may carry its own brand stylesheet, generated from a design system variation. Starting from what the person has (section 3.3): a text or a PDF, proposed in one go, each part citing its sentence or page, assumptions marked and reviewed first; Talk it through opens on three ways in (section 5.4). Publishing a world (section 3.4): a world package, never application code, committed to the deployment's publishing repository by a `p:Publication` effect; launching is the author's. |
| 0.69 | 2026-12-19 | For the Studio's stage 2 types. A create form asks for a many-valued link the object needs to exist, as a choice of several, and may offer only the objects meeting a shape it names (`p:offersOnly`) (section 5.3). Inputs: a domain description (`p:DomainDescription`), and joins (`p:Joins`), completed with the descriptions the object links to (`p:usesAlong`) and checked as a joined world. Effects: a state change may leave out what the commit creates (`p:exceptCreated`); a link may replace one that shares its value along a relationship (`p:replacingSameAlong`); a recombination (`p:Recombination`) makes a new version from the current joins and the descriptions linked now, or, when they do not combine, stops there and returns the reasons. A skill is given the world description each record it reads holds (section 3.3). |
| 0.70 | 2026-12-19 | Drafting from a text or a PDF (section 3.3, Asking). Nothing is asked of the model until the person chooses how to start. A PDF is never read by the platform: its pages are counted from its structure to hold the bound, or left unknown where the structure does not show them, and a citation of a PDF keeps its page when it is in the document, its words as the model read them. The proposal lists its assumptions by part, apart from the value, which holds no marks, and records what it was drafted from. Each assumption is accepted, changed in a sentence or talked through; a commit from a proposal with unsettled assumptions is refused. |
| 0.71 | 2026-12-19 | Looks (section 3.1): the platform's look properties, product name, logo, brand color, typeface, corner radius, density and surfaces, taken by any type through its shape; a brand color checked for contrast and refused with the nearest that passes, a logo checked and refused naming what it holds, never cleaned; `p:copiesLook` keeps a look on a created object; `p:describedAlong` and `p:lookAlong` let an object preview a description it reaches, in the look it reaches; the stylesheet made by the gateway, token values only, checked as it is made. Effect: an unlink (`p:Unlink`). Preview, in detail (section 3.4): a world shown in a look is named by the description and the look together, its stylesheet served at `api/look.css`. |
| 0.72 | 2026-12-19 | Persistence (section 3.4): the journal fingerprints the ontology as well as the seed graph, so a journal written under one model is refused at start under another, rather than replayed into a graph that no longer conforms and refuses every change. |
| 0.73 | 2026-12-20 | Tapestry names nothing from the platform's first deployment: the namespace is `https://w3id.org/tapestry-platform/` (section 3.1), every ontology's path under it, and the example data's `https://example.org/tapestry-data/`; journals written under the old namespace are refused, as any written on a different ontology. |
| 0.74 | 2026-12-20 | Namespace (section 3.1): a world's ontology carries its own look, checked as the world opens, its brand stylesheet served with the world; `p:brand` and the design system's named brands for worlds are gone, so no world's brand is in the platform's code. Looks: `p:darkLogo`, an optional copy of the logo for dark mode, checked as the logo is. |
| 0.75 | 2026-12-20 | Persistence (section 3.4): a refusal names the journal and whether it is stale (written on a different ontology or seed) or changed (its chain broken). In development mode, when asked at start, a stale journal is set aside, renamed beside itself and never deleted, and the world starts again from its seed; a changed journal is never set aside, and asking outside development mode is refused. |
