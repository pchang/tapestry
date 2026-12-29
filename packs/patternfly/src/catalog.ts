import commonSchema from '../catalog/schema/common.schema.json';
import componentsSchema from '../catalog/schema/components.schema.json';
import patternsSchema from '../catalog/schema/patterns.schema.json';
import tokensSchema from '../catalog/schema/tokens.schema.json';
import viewSchema from '../catalog/view.schema.json';
import componentsFile from '../catalog/components.json';
import patternsFile from '../catalog/patterns.json';
import tokensFile from '../catalog/tokens.json';

export type Level = 'atom' | 'molecule' | 'organism' | 'layout' | 'template';

export interface CatalogComponent {
  id: string;
  level: Level;
  import: { package: string; export: string };
  purpose: string;
  useWhen: string[];
  avoidWhen: string[];
  props: Record<string, unknown>;
  children: null | { accepts: string[]; minItems?: number; maxItems?: number };
  responsive: string;
  accessibility: string[];
  examples: ViewNode[];
  overlay?: boolean;
}

/** A button's role in an interaction, or, on an Alert, dismiss: a close button puts it away (design system spec 5.2). */
export type Intent = 'submit' | 'cancel' | 'back' | 'edit' | 'discard' | 'minimize' | 'expand' | 'select' | 'select-all' | 'clear-selection' | 'ask-list' | 'clear-narrowing' | 'dismiss';

export interface ViewNode {
  component: string;
  props?: Record<string, unknown>;
  bind?: string;
  action?: { method: string; target: string };
  because?: string;
  field?: string;
  intent?: Intent;
  /** A graph object the node opens in the object panel (design system spec 4.4). Only on a Card or a Button. */
  opens?: string;
  /** A graph object, or the chosen objects, a Button starts a conversation about in the chat (design system spec 4.1, Ask about this). */
  asks?: string | string[];
  /** A graph object the node chooses for a batch action (design system spec 4.3). Only on a Card or a table row (Tr). */
  selects?: string;
  /** A method a Button runs on every chosen object (design system spec 4.3). */
  batch?: string;
  /** An object type a Button opens the create form for (platform spec 5.3). */
  creates?: string;
  /** With creates: the object the new one is created inside. */
  within?: string;
  /** An object a Button opens the edit form for (platform spec 5.3). */
  edits?: string;
  /** An object holding a world description whose preview world a Button opens (platform spec 3.4, Many worlds). */
  previews?: string;
  /** An assumption of a proposal a Button settles (platform spec 3.3, Settling each assumption; design system spec 5.1, Assumptions first). */
  settles?: { part: string; how: 'accept' | 'change' | 'send' | 'help' };
  /** A field a Button or a Card fills with a value, such as the nearest brand color that passes (design system spec 5.1), or a figure to open (4.4). */
  fills?: { field: string; value: string };
  /**
   * Draws the node in a frame of its own, in a look the host gives (RenderHost `lookStylesheet`) and in light or dark mode, so
   * a look being chosen is seen as it will be (design system spec 5.1, A variation's form). The frame is inert: a sample.
   */
  framesLook?: 'light' | 'dark';
  /** A type whose objects a Title or Button lists on a page of their own, as a link (design system spec 4.3, Home). */
  lists?: string;
  /** A place on the page a Title marks, which a Button may jump to, such as your-work (design system spec 4.3, The greeting). */
  anchor?: string;
  /** The anchor a Button jumps to on the same page: it scrolls there and moves focus to the heading. */
  jumpsTo?: string;
  /** A web address outside the app a Button links to, opening in a new tab; only an http or https address (design system spec 4.4, Overview). */
  visits?: string;
  /** A place in the app a Button goes to, as a link, such as Back to Home (design system spec 4.3, Home). */
  goes?: 'home';
  /** A metric whose objects a Card or Button shows on a page of their own, as a link (platform spec 5.1, Home). */
  shows?: string;
  children?: ViewNode[];
}

export interface ViewSpec {
  pattern: string;
  because: string;
  root: ViewNode;
}

export const schemas = {
  common: commonSchema,
  components: componentsSchema,
  patterns: patternsSchema,
  tokens: tokensSchema,
  view: viewSchema,
};

export const catalog = {
  components: componentsFile.components as CatalogComponent[],
  patterns: patternsFile.patterns as { id: string }[],
  tokens: tokensFile.groups.flatMap((group) => group.tokens.map((token) => token.name)),
  /**
   * The brands' palettes, each under the key a world names it by: PatternFly palette tokens with the values the brand
   * sets. The first is the platform's own, Pablo (design system spec 1, Brands).
   */
  brands: tokensFile.brands,
  files: { components: componentsFile, patterns: patternsFile, tokens: tokensFile },
};

export const componentsById = new Map(catalog.components.map((c) => [c.id, c]));
