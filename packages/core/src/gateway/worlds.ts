import type { IncomingMessage } from 'node:http';
import { LookError, stylesheetOf, type Look } from '../design/look';
import type { Gateway } from './gateway';

/**
 * The worlds one gateway server serves (platform spec 3.4, Many worlds; deployment.md, Worlds). A world is an ontology,
 * its graph and its journal, held by a gateway of its own, so nothing in one world reaches another: not an object, a
 * person, a permission or a search result. Each is named by its address.
 */

export interface ServedWorld {
  /** Its name in addresses, /worlds/<name>/: lowercase letters, digits and hyphens. */
  name: string;
  gateway: Gateway;
  /**
   * A preview world: built in memory with no journal, acted in as any of its people, as in development, by whoever it
   * admits. It takes no outside agents and its signatures are development signatures.
   */
  preview: boolean;
  /** Whether the request may reach the world at all. Without it, any request the deployment authenticates may. */
  admits?: (req: IncomingMessage) => boolean | Promise<boolean>;
  /** The look it is shown in, when opened in one (platform spec 3.1, Looks): its stylesheet, made as it opened, and its brand. */
  look?: ServedLook;
}

/** A served world's look: the stylesheet the page loads, and the product name and logos it shows in place of the platform's. */
export interface ServedLook {
  productName: string;
  logo?: string;
  darkLogo?: string;
  stylesheet: string;
}

/** A look as it is served: its stylesheet made and checked now. Throws LookError, naming each problem, when it does not pass. */
export function servedLookOf(look: Look): ServedLook {
  return { productName: look.productName, ...(look.logo ? { logo: look.logo } : {}), ...(look.darkLogo ? { darkLogo: look.darkLogo } : {}), stylesheet: stylesheetOf(look) };
}

/**
 * The look a world's own ontology carries, served (platform spec 3.1, Namespace), or undefined when it carries none. A world
 * whose look does not pass is not served: the error names each problem.
 */
export function ownServedLook(name: string, gateway: Gateway): ServedLook | undefined {
  const look = gateway.ownLook();
  if (!look) return undefined;
  try {
    return servedLookOf(look);
  } catch (error) {
    if (error instanceof LookError) throw new Error(`The world ${name}'s look is refused: ${error.reasons.join('; ')}`);
    throw error;
  }
}

const NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** How many preview worlds are served at once (platform spec 3.4, Preview, in detail). */
export const PREVIEW_LIMIT = 20;

/** Who may reach a preview world, as seen from one object it was opened from. */
export type Admits = (req: IncomingMessage) => boolean | Promise<boolean>;

export class Worlds {
  private readonly served = new Map<string, ServedWorld>();
  /** The deployment's main world, also served at the root addresses: /, /api and /mcp. */
  readonly main: ServedWorld;

  /** Preview worlds by when they were last opened, longest ago first. */
  private readonly opened: string[] = [];
  /** Preview worlds being built, so two opens of one description build it once. */
  private readonly building = new Map<string, Promise<ServedWorld>>();
  /** For each preview world, who may reach it from each object it was opened from: whoever any of them admits. */
  private readonly sources = new Map<string, Map<string, Admits>>();

  constructor(main: { name: string; gateway: Gateway; look?: ServedLook }, private readonly previewLimit = PREVIEW_LIMIT) {
    this.main = this.serve(main.name, main.gateway, main.look ? { look: main.look } : {});
  }

  /**
   * Opens a preview world (platform spec 3.4, Preview, in detail): the one already served under the name, or one built now.
   * It admits whoever any object it was opened from admits. Opening one past the limit stops the one opened longest ago.
   */
  async openPreview(name: string, source: { object: string; admits: Admits; look?: ServedLook }, build: () => Promise<Gateway>): Promise<ServedWorld> {
    const sources = this.sources.get(name) ?? new Map<string, Admits>();
    sources.set(source.object, source.admits);
    let world = this.served.get(name);
    if (world && !world.preview) throw new Error(`A world named ${name} is already served`);
    if (!world) {
      let pending = this.building.get(name);
      if (!pending) {
        pending = (async () => {
          const gateway = await build();
          this.sources.set(name, sources);
          return this.serve(name, gateway, {
            preview: true,
            ...(source.look ? { look: source.look } : {}),
            admits: async (req) => {
              for (const admits of this.sources.get(name)?.values() ?? []) if (await admits(req)) return true;
              return false;
            },
          });
        })().finally(() => this.building.delete(name));
        this.building.set(name, pending);
      }
      world = await pending;
    }
    // Sources added while it was built are kept, and it moves to the end of the order.
    const kept = this.sources.get(name)!;
    for (const [object, admits] of sources) kept.set(object, admits);
    const at = this.opened.indexOf(name);
    if (at >= 0) this.opened.splice(at, 1);
    this.opened.push(name);
    while (this.opened.length > this.previewLimit) this.stop(this.opened[0]);
    return world;
  }

  /** Serves a world at /worlds/<name>/. Refuses a name already served, or one an address cannot hold. */
  serve(name: string, gateway: Gateway, options: { preview?: boolean; admits?: ServedWorld['admits']; look?: ServedLook } = {}): ServedWorld {
    if (!NAME.test(name)) throw new Error(`A world's name is lowercase letters, digits and hyphens, at most 63: ${JSON.stringify(name)}`);
    if (this.served.has(name)) throw new Error(`A world named ${name} is already served`);
    // A world is shown in the look it was opened in, or else in its own (platform spec 3.1, Namespace and Looks).
    const look = options.look ?? ownServedLook(name, gateway);
    const world: ServedWorld = { name, gateway, preview: options.preview ?? false, ...(options.admits ? { admits: options.admits } : {}), ...(look ? { look } : {}) };
    this.served.set(name, world);
    return world;
  }

  /** The world served under a name, if any. */
  find(name: string): ServedWorld | undefined {
    return this.served.get(name);
  }

  /** Stops serving a preview world; what was done in it is gone. The main world and journaled worlds are never stopped. */
  stop(name: string): boolean {
    const world = this.served.get(name);
    if (!world) return false;
    if (!world.preview) throw new Error(`Only a preview world can be stopped: ${name} is not one`);
    const at = this.opened.indexOf(name);
    if (at >= 0) this.opened.splice(at, 1);
    this.sources.delete(name);
    return this.served.delete(name);
  }

  names(): string[] {
    return [...this.served.keys()];
  }
}
