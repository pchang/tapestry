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
declare module 'shacl-engine/lib/namespaces.js' {
  import type { NamedNode } from '@rdfjs/types';
  type Namespace = Record<string, NamedNode>;
  export const owl: Namespace;
  export const rdf: Namespace;
  export const rdfs: Namespace;
  export const sh: Namespace;
  export const xsd: Namespace;
}
declare module 'shacl-engine/lib/parsePath.js' {
  export default function parsePath(ptr: unknown): unknown;
}
declare module 'shacl-engine/lib/sparql.js' {
  export function stringifyPath(path: unknown): string | null;
}
