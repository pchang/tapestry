// Minimal types for shacl-engine 1.1, which ships none.
declare module 'shacl-engine' {
  import type { DatasetCore, NamedNode, Term } from '@rdfjs/types';
  export interface ValidationResult {
    message: Term[];
    focusNode: { term: Term };
    sourceShape?: { term: Term };
  }
  export interface ValidationReport {
    conforms: boolean;
    results: ValidationResult[];
  }
  export class Validator {
    constructor(shapes: DatasetCore, options: { factory: unknown; validations?: unknown; targetResolvers?: unknown });
    validate(data: { dataset: DatasetCore; terms?: Iterable<Term> }, shapes?: { terms: NamedNode[] }[]): Promise<ValidationReport>;
  }
}
declare module 'shacl-engine/sparql.js' {
  export const validations: unknown;
  export const targetResolvers: unknown;
}
// shacl-engine's own helpers for its SPARQL constraints, reused so they read shapes exactly as it does.
declare module 'shacl-engine/lib/namespaces.js' {
  type Namespace = Record<string, unknown> & { (name?: string): unknown };
  export const owl: Namespace;
  export const sh: Namespace;
}
declare module 'shacl-engine/lib/parsePath.js' {
  export default function parsePath(ptr: unknown): unknown;
}
declare module 'shacl-engine/lib/sparql.js' {
  export function bindingsToObject(row: unknown): Record<string, unknown>;
  export function stringifyPath(path: unknown): string | null;
}
