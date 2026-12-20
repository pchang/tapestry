# The evaluation set

Measures the Studio's guide: the modeling skill and the compiler behind it (spec/domain-studio.md, 5. The Evaluation Set).

Each folder is one reference world. A reference world of one area holds:

- `notes.md`: what someone in that work knows, in their words.
- `reference.json`: the domain description a good modeler would draw from the notes. It names no areas, and it compiles.
- `alternatives.json`: other names a good modeler might use for its types, state values and methods.

A joined reference world (spec/domain-studio.md, 5, Joins) holds instead:

- `notes.md`: how its areas meet, in a person's words.
- `world.json`: the joined world's name, label and purpose.
- `domains/`: the reference domain descriptions it uses, each complete alone.
- `joins.json`: the joins a good modeler would draw between them.
- `alternatives.json`, optional: other names for the methods the joins add.

`clinical-study` spans two areas, clinical operations and drug safety, and is a joined reference world.

`life-sciences` is the proof: the hand-written life sciences world restated by `restateWorld` in packages/core. Its `comparison.md` sets the original beside the restatement, part by part, and lists every part the description form cannot hold. The restatement test checks that the folder matches; after a change to the life sciences world, write it again with `WRITE_RESTATEMENT=1 npx vitest run src/ontology/restate.test.ts` in packages/core, and commit it with the change.

A run talks each world through in a fresh Studio. A model stands in for the person and answers from the notes. For a world of one area, the modeling skill shapes a domain model, and its proposal is scored against the reference: the types, relationships, state values and methods it found, missed and invented. For a joined world, its domain descriptions are made accepted domain models, the joining skill shapes the joins, and they are scored against the reference joins: the things declared the same, and the relationships, methods and roles' reach across areas.

```
TAPESTRY_ANTHROPIC_API_KEY=... npx tsx templates/studio/evals/run.ts [world ...]
```

The scores go to `results/<date>-<commit>.json`. Commit them with the change they measure. The tests check that the set is well formed and that a run works, with scripted models. They never call a model.
