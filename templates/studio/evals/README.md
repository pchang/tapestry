# The evaluation set

Measures the Studio's guide: the modeling skill and the compiler behind it (spec/domain-studio.md, 5. The Evaluation Set).

Each folder is one reference world:

- `notes.md`: what someone in that work knows, in their words.
- `reference.json`: the world description a good modeler would draw from the notes. It compiles.
- `alternatives.json`: other names a good modeler might use for its types, state values and methods.

A run talks each world through in a fresh Studio. A model stands in for the person and answers from the notes. The guide's proposal is scored against the reference: the types, relationships, state values and methods it found, missed and invented.

```
LSH_ANTHROPIC_API_KEY=... npx tsx templates/studio/evals/run.ts [world ...]
```

The scores go to `results/<date>-<commit>.json`. Commit them with the change they measure. The tests check that the set is well formed and that a run works, with scripted models. They never call a model.
