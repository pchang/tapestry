import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import * as oxigraph from 'oxigraph';
import type { JournalKind } from './gateway';

/**
 * The gateway's append-only journal (platform spec section 3.4, Persistence).
 *
 * One JSON entry per line. Each entry holds the statements a commit or a recorded read removed
 * and added, as N-Quads, and a SHA-256 fingerprint chained to the entry before it. Entries are
 * flushed to disk before the gateway answers. Opening a journal verifies the whole chain.
 */

export interface JournalEntry {
  seq: number;
  kind: 'genesis' | JournalKind;
  at: string;
  /** Fingerprint of the seed graph this journal builds on. Genesis entry only. */
  seed?: string;
  removed: string;
  added: string;
  prev: string;
  hash: string;
}

/** A journal the gateway refuses to start from, naming it (platform spec 3.4, Persistence). */
export class JournalError extends Error {
  constructor(
    message: string,
    readonly path: string,
  ) {
    super(message);
  }
}

/** A journal whose chain is broken: changed, cut short or reordered. Never set aside; refused until it is restored. */
export class ChangedJournalError extends JournalError {}

/** A journal written on a different ontology or seed graph. In development mode it may be set aside. */
export class StaleJournalError extends JournalError {}

export interface OpenJournalOptions {
  /** Set a stale journal aside, renamed beside itself, and start again from the seed. Development mode only. */
  setAsideStale?: boolean;
}

const GENESIS_PREV = '0'.repeat(64);

function fingerprint(entry: Omit<JournalEntry, 'hash'>): string {
  const { seq, kind, at, seed, removed, added, prev } = entry;
  return createHash('sha256').update(JSON.stringify({ seq, kind, at, seed, removed, added, prev })).digest('hex');
}

export function toNQuads(quads: oxigraph.Quad[]): string {
  if (!quads.length) return '';
  return new oxigraph.Store(quads).dump({ format: 'application/n-quads' });
}

export function fromNQuads(text: string): oxigraph.Quad[] {
  if (!text) return [];
  const store = new oxigraph.Store();
  store.load(text, { format: 'application/n-quads' });
  return store.match(null, null, null, null) as oxigraph.Quad[];
}

export function seedFingerprint(sources: string[]): string {
  const hash = createHash('sha256');
  for (const source of sources) hash.update(source).update('\u0000');
  return hash.digest('hex');
}

export class Journal {
  private constructor(
    private readonly path: string,
    private last: JournalEntry,
  ) {}

  /**
   * Opens or creates a journal for a seed. Returns the journal and its entries after genesis,
   * in order, once the chain and the seed fingerprint have been checked. A stale journal is refused, or, when asked, set
   * aside and replaced by a new one; setAside then says where it went. A changed journal is always refused.
   */
  static open(path: string, seed: string, now: Date, options: OpenJournalOptions = {}): { journal: Journal; entries: JournalEntry[]; setAside?: string } {
    if (!existsSync(path)) return Journal.create(path, seed, now);

    const entries = Journal.verified(path);
    if (entries[0].seed !== seed) {
      if (!options.setAsideStale) {
        throw new StaleJournalError(`The journal ${path} was written on a different ontology or seed graph. Replaying it would give a wrong state.`, path);
      }
      const setAside = Journal.setAside(path, now);
      return { ...Journal.create(path, seed, now), setAside };
    }
    return { journal: new Journal(path, entries.at(-1)!), entries: entries.slice(1) };
  }

  private static create(path: string, seed: string, now: Date): { journal: Journal; entries: JournalEntry[] } {
    mkdirSync(dirname(path), { recursive: true });
    const body = { seq: 0, kind: 'genesis' as const, at: now.toISOString(), seed, removed: '', added: '', prev: GENESIS_PREV };
    const genesis = { ...body, hash: fingerprint(body) };
    const journal = new Journal(path, genesis);
    journal.write(genesis);
    return { journal, entries: [] };
  }

  /** Every entry, genesis first, once the chain has been checked. */
  private static verified(path: string): JournalEntry[] {
    const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean);
    const entries: JournalEntry[] = [];
    let prev = GENESIS_PREV;
    lines.forEach((line, i) => {
      let entry: JournalEntry;
      try {
        entry = JSON.parse(line);
      } catch {
        throw new ChangedJournalError(`Entry ${i} of the journal ${path} is not readable. The journal may have been changed or cut short.`, path);
      }
      if (entry.seq !== i) throw new ChangedJournalError(`Entry ${i} of the journal ${path} is out of order. The journal may have been changed.`, path);
      if (entry.prev !== prev || fingerprint(entry) !== entry.hash) {
        throw new ChangedJournalError(`Entry ${i} of the journal ${path} does not match its fingerprint. The journal may have been changed.`, path);
      }
      prev = entry.hash;
      entries.push(entry);
    });
    if (!entries.length || entries[0].kind !== 'genesis') throw new ChangedJournalError(`The journal ${path} has no genesis entry.`, path);
    return entries;
  }

  /** Renames a journal beside itself, with the time, never over another file. Returns where it went. */
  private static setAside(path: string, now: Date): string {
    const ext = extname(path);
    const stem = join(dirname(path), `${basename(path, ext)}.set-aside-${now.toISOString().replace(/[-:]|\.\d+/g, '')}`);
    let target = `${stem}${ext}`;
    for (let n = 2; existsSync(target); n++) target = `${stem}-${n}${ext}`;
    renameSync(path, target);
    return target;
  }

  /** Appends an entry and flushes it to disk. Throws if it cannot, so the caller changes nothing. */
  append(kind: JournalKind, at: Date, removed: oxigraph.Quad[], added: oxigraph.Quad[]): JournalEntry {
    const body = { seq: this.last.seq + 1, kind, at: at.toISOString(), removed: toNQuads(removed), added: toNQuads(added), prev: this.last.hash };
    const entry = { ...body, hash: fingerprint(body) };
    this.write(entry);
    this.last = entry;
    return entry;
  }

  private write(entry: JournalEntry) {
    const fd = openSync(this.path, 'a');
    try {
      writeSync(fd, `${JSON.stringify(entry)}\n`);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  }
}
