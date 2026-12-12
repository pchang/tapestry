# CLAUDE.md

This repo holds Tapestry: a product that lets companies describe their own world model and run an ontology-driven, AI-native application on it. Read `spec/product.md`, then `spec/ai-native-platform-spec.md`, before doing any work here.

## Working rules

- **Spec first.** The specs are the asset and lead the code. If the code needs a change that reflects a gap in a spec, propose the spec change first, then build it.
- **When you change a spec,** bump its version, update the date and add a row to its Version Log.
- **No shortcuts.** Build to the quality requirements (platform spec section 7, product spec section 8) and the domain obligations. Do not stub, fake or hardcode behavior a spec defines. If something cannot be built yet, say so and record it as an open question in the spec.
- **Keep the platform and product specs domain-free.** Concrete domains, personas and journeys go in template domain specs under `spec/`, such as `spec/domain-life-sciences.md`, never in the platform or product spec.
- **No hardcoded screens.** Navigation, actions and UI are derived from the ontology, graph and context (platform spec sections 2 and 3). A new domain needs only a new ontology and seed graph; a new customer needs only their own description.
- **Agents go through the gateway.** No code path may read or write a graph except through the intelligence gateway.
- **Tenants never meet.** Every request belongs to one organization, project and environment. No code path may read or write across them (product spec sections 5 and 8). The one exception is learning across organizations: only the shapes of role variants, only from organizations that opted in, exactly as product spec section 3, Members and access, says. Nothing else leaves a tenant.
- **Design systems through the catalog.** UI is built only from the design system pack in use, through its catalog (see `spec/design-system.md`). PatternFly is the default pack; use the `patternfly` MCP server in `.mcp.json` to look up its components and guidelines.
- **Models through adapters.** Code never calls a model provider directly; it goes through the gateway's model interfaces, so a customer can connect their own.
- **Secrets never in the repository.** Keys and secrets come from the environment's secret store.
- **Template terminology.** Each template's domain spec has its own terminology rules. In the life sciences template, never call a person in a study a "subject": use patient, or participant where the study has no disease state.
