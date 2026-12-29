/**
 * An object begun as a whole (platform spec 3.3, Starting points, A whole): the object with its parts, from an approved
 * template or from a document a connected model read. Browser-safe: the page shows with the same rules what the gateway creates.
 */

/** A value of a part: text of a datatype, a coded value, or a link to another part by its key. */
export type RawValue = { property: string } & ({ text: string; datatype: string } | { iri: string } | { ref: string });

/** One part, before it is an object. A link to the object itself has the key WHOLE. */
export interface RawPart {
  key: string;
  type: string;
  values: RawValue[];
  /** The page of the document it came from. */
  page?: number;
}

/** The key of the object the parts belong to. */
export const WHOLE = 'whole';

/** What an object begins from: the values of its own form, by field name, and its parts. */
export interface WholeContent {
  values: Record<string, string>;
  parts: RawPart[];
}

/** A part as the person reads it. */
export interface WholePart {
  key: string;
  type: string;
  typeLabel: string;
  pluralLabel: string;
  title: string;
  details: { label: string; value: string }[];
  /** The part it belongs to, by key, when that is not the object itself. */
  within?: string;
  page?: number;
}

/** What an object begins from, for the person to complete. */
export interface WholeStart {
  /** What a create names to begin from it: the template, or what was read from the document. */
  from: { template: string } | { reading: string };
  label: string;
  values: Record<string, string>;
  parts: WholePart[];
  /** Parts it brings that the person's role may not read. */
  unseen: number;
  /** For a document: the model that read it, and what was left out in reading, with why. */
  model?: string;
  leftOut?: { label: string; problems: string[] }[];
}

/** What a create begins from (platform spec 3.3, A whole): never the parts themselves, which the gateway holds. */
export interface WholeFrom {
  template?: string;
  reading?: string;
  /** A template's blanks, by name. */
  blanks?: Record<string, string>;
  /** The parts the person left out, by key. */
  leftOut?: string[];
}

/** At most this many parts are read from one document. */
export const MOST_PARTS = 300;
/** A blank is a short name, such as a product's. */
export const LONGEST_BLANK = 200;

/** The keys left out, with every part contained in one of them, however deep. */
export function leftOutWith(parts: { key: string; within?: string }[], leftOut: Iterable<string>): Set<string> {
  const out = new Set(leftOut);
  for (let before = -1; before !== out.size; ) {
    before = out.size;
    for (const p of parts) if (p.within && out.has(p.within)) out.add(p.key);
  }
  return out;
}

/** A template's text with its blanks filled in. */
export const fillBlanks = (text: string, blanks: Record<string, string>) => text.replace(/\{([A-Za-z]\w*)\}/g, (all, name: string) => blanks[name] ?? all);

// ------------------------------------------------------------------ a document read by a connected model

/** A field the model may fill in, as it is given it. */
export interface ReadableField {
  name: string;
  label: string;
  kind: 'text' | 'number' | 'wholeNumber' | 'date' | 'choice' | 'link';
  description?: string;
  required: boolean;
  /** choice: the names it may take. */
  choices?: { name: string; label: string }[];
  /** link: the types of part it may point to, by name, and whether it may point to several. */
  to?: string[];
  many?: boolean;
}

export interface ReadableType {
  name: string;
  label: string;
  description?: string;
  fields: ReadableField[];
}

/** What a model wrote: values by field name; a link gives the keys of the parts it points to, separated by spaces. */
export interface WrittenPart {
  key: string;
  type: string;
  values: { field: string; value: string }[];
  page?: number;
}

export interface ReadingRequest {
  document: { name: string; data: string; pages: number };
  /** The object the document describes. */
  object: ReadableType;
  parts: ReadableType[];
  mostParts: number;
  /** What it gave before, and what was wrong with it. */
  refused?: { values: WrittenPart['values']; parts: WrittenPart[]; problems: string[] };
}

export interface WrittenWhole {
  values: WrittenPart['values'];
  parts: WrittenPart[];
  /** The model, as the provider reports it. */
  model: string;
}

/** A connected model that reads a document into structure (platform spec 3.3, A document read into structure). */
export interface ReadingModel {
  readonly model: string;
  read(request: ReadingRequest): Promise<WrittenWhole>;
}
