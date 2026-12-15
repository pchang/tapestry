import type { IncomingMessage } from 'node:http';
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
}

const NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export class Worlds {
  private readonly served = new Map<string, ServedWorld>();
  /** The deployment's main world, also served at the root addresses: /, /api and /mcp. */
  readonly main: ServedWorld;

  constructor(main: { name: string; gateway: Gateway }) {
    this.main = this.serve(main.name, main.gateway);
  }

  /** Serves a world at /worlds/<name>/. Refuses a name already served, or one an address cannot hold. */
  serve(name: string, gateway: Gateway, options: { preview?: boolean; admits?: ServedWorld['admits'] } = {}): ServedWorld {
    if (!NAME.test(name)) throw new Error(`A world's name is lowercase letters, digits and hyphens, at most 63: ${JSON.stringify(name)}`);
    if (this.served.has(name)) throw new Error(`A world named ${name} is already served`);
    const world: ServedWorld = { name, gateway, preview: options.preview ?? false, ...(options.admits ? { admits: options.admits } : {}) };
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
    return this.served.delete(name);
  }

  names(): string[] {
    return [...this.served.keys()];
  }
}
