/**
 * Several processes at once (platform spec 5.4; design system spec 4.1 and 5.1). A process is one method being run on
 * one object through its archetype's pattern. One is in front; the others wait in the dock with what was given so far.
 * Nothing here commits anything: a process only commits when the person finishes it.
 */

import type { WholeStart } from '../data/client';

/** What a form is for: a new object of a type, inside an object when given, or an existing object. */
export type FormTarget = { mode: 'create'; type: string; within?: string } | { mode: 'edit'; object: string };

export type StartState = { status: 'choosing' } | { status: 'opening' } | { status: 'refused'; reasons: string[] };

/** The document chosen to begin from. Never kept on the device: it is too large (design system spec 5.1). */
export const DOCUMENT_FIELD = 'startingDocument';

/** Creating or editing an object, as far as the person has got (platform spec 5.3; design system spec 5.1). */
export interface FormWork {
  target: FormTarget;
  /** The object's values as the form first showed them, so a returning edit tells what the person changed from what others did. */
  base?: Record<string, string>;
  /** How to begin, when a skill names the ways (platform spec 3.3, Starting points), and whether it has begun. */
  start: Record<string, string>;
  starting: StartState;
  begun: boolean;
  /** What it began from, with its parts, and what was asked to open it, so going back and on again keeps what was changed. */
  whole?: WholeStart;
  opened?: string;
  /** Which parts are kept, and which types of part are open to look at. */
  parts: Record<string, string>;
  /** Whether it has the whole screen. */
  isFullScreen?: boolean;
}

export const newForm = (target: FormTarget): FormWork => ({ target, start: {}, starting: { status: 'choosing' }, begun: false, parts: {} });

/**
 * A returning form's values (platform spec 5.4, Several at once): what the person changed, and everything else as the
 * object is now, so an edit set aside never puts back what others changed meanwhile.
 */
export function returningValues(base: Record<string, string>, given: Record<string, string>, now: Record<string, string>): Record<string, string> {
  const names = new Set([...Object.keys(base), ...Object.keys(given), ...Object.keys(now)]);
  return Object.fromEntries([...names].map((n) => [n, (given[n] ?? '') === (base[n] ?? '') ? now[n] ?? '' : given[n] ?? '']));
}

/** How far along a process is, in its archetype's terms (design system spec 5.1). */
export interface Progress {
  /** From 0 to 1; null while the amount of work left is unknown, such as while a model drafts. */
  fraction: number | null;
  /** The progress in words, such as "2 of 3 fields" or "Running, 40%". */
  words: string;
  /** How it ended, or that it cannot go on. Shown with an icon and words, never color alone. */
  status?: 'success' | 'danger';
}

/** What a process keeps while it is set aside. Never a typed signature: signing always starts fresh. */
export interface ProcessSnapshot {
  /** Field values given so far, by field name. */
  values: Record<string, string>;
  /** The background run a Start and track process started. */
  run?: string;
  /** The draft a Review a draft process is deciding on. */
  draft?: string;
  /** The skill's proposal the values started from (platform spec 3.3, Skills). */
  proposal?: string;
  /** The conversation a Talk it through process is having (platform spec 3.3, Asking). */
  conversation?: string;
  /** Whether the person was editing the draft. */
  editing?: boolean;
  /** The form of a process that creates or edits an object. */
  form?: FormWork;
  /** What the process is called, when not by its method and object. */
  title?: string;
  progress: Progress;
}

export interface ProcessRecord extends ProcessSnapshot {
  id: string;
  object: string;
  objectIdentifier: string;
  method: string;
  /** The method's label, such as Triage. */
  label: string;
  /** The method's interaction archetype, such as Fill in. */
  archetype: string;
}

export interface ProcessState {
  /** The process in front, if any. */
  front?: ProcessRecord;
  /** Processes set aside, oldest first. */
  docked: ProcessRecord[];
}

/** The fields never kept for a set-aside process. */
export const NEVER_KEPT = new Set(['signatureName']);

export const NOT_STARTED: Progress = { fraction: 0, words: 'Not started' };

export const processTitle = (p: Pick<ProcessRecord, 'label' | 'objectIdentifier' | 'title'>) => p.title ?? `${p.label} ${p.objectIdentifier}`;

// ---------------------------------------------------------------- state changes

/**
 * Opens a process for an object and method: the one already set aside for it, or a new one. The front one is set aside.
 * Creating always starts a new one, as each is another object.
 */
export function openProcess(state: ProcessState, start: Omit<ProcessRecord, 'id' | 'values' | 'progress'>, newId: () => string): ProcessState {
  const creates = start.form?.target.mode === 'create';
  if (!creates && state.front && state.front.object === start.object && state.front.method === start.method) return state;
  const existing = creates ? undefined : state.docked.find((p) => p.object === start.object && p.method === start.method);
  if (existing) return restoreProcess(state, existing.id);
  const docked = state.front ? [...state.docked, state.front] : state.docked;
  return { front: { ...start, id: newId(), values: {}, progress: NOT_STARTED }, docked };
}

/** Sets the front process aside in the dock. */
export function minimizeProcess(state: ProcessState): ProcessState {
  if (!state.front) return state;
  return { docked: [...state.docked, state.front] };
}

/** Brings a set-aside process to the front; the front one takes its place in the dock. */
export function restoreProcess(state: ProcessState, id: string): ProcessState {
  const target = state.docked.find((p) => p.id === id);
  if (!target) return state;
  const docked = state.docked.filter((p) => p.id !== id);
  return { front: target, docked: state.front ? [...docked, state.front] : docked };
}

/** Ends a process, in front or set aside: finished, or closed without committing. */
export function endProcess(state: ProcessState, id: string): ProcessState {
  return { front: state.front?.id === id ? undefined : state.front, docked: state.docked.filter((p) => p.id !== id) };
}

/** What changes in a process: the parts that do, or how to work them out from the process as it is. */
export type ProcessChange = Partial<ProcessSnapshot> | ((process: ProcessRecord) => Partial<ProcessSnapshot>);

/** Keeps what a process has given so far. */
export function updateProcess(state: ProcessState, id: string, change: ProcessChange): ProcessState {
  const apply = (p: ProcessRecord) => {
    if (p.id !== id) return p;
    const snapshot = typeof change === 'function' ? change(p) : change;
    const values = snapshot.values && Object.fromEntries(Object.entries(snapshot.values).filter(([k]) => !NEVER_KEPT.has(k)));
    return { ...p, ...snapshot, ...(values ? { values } : {}) };
  };
  return { front: state.front && apply(state.front), docked: state.docked.map(apply) };
}

// ---------------------------------------------------------------- kept on the device

const storageKey = (person: string) => `pablo.processes.${person}`;

/**
 * The person's processes, kept on this device until each is finished or closed (design system spec 4.1). Whatever was
 * in front when the page closed comes back in the dock, so a reload never opens something over the page.
 */
export function loadProcesses(person: string, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): ProcessState {
  try {
    const saved = JSON.parse(storage?.getItem(storageKey(person)) ?? 'null') as ProcessState | null;
    if (!saved || !Array.isArray(saved.docked)) return { docked: [] };
    const all = [...saved.docked, ...(saved.front ? [saved.front] : [])].filter(isRecord);
    return { docked: all.map((p) => stopped({ ...p, values: Object.fromEntries(Object.entries(p.values).filter(([k]) => !NEVER_KEPT.has(k))) })) };
  } catch {
    return { docked: [] };
  }
}

/** A document being read when the page closed is no longer being read: the process says so, to be started again. */
function stopped(p: ProcessRecord): ProcessRecord {
  if (p.form?.starting.status !== 'opening') return p;
  const starting: StartState = { status: 'refused', reasons: ['The page was closed before it was ready. Start it again.'] };
  return { ...p, form: { ...p.form, starting }, progress: { fraction: 0, words: 'Could not be started', status: 'danger' } };
}

function withoutDocument(p: ProcessRecord): ProcessRecord {
  if (!p.form?.start[DOCUMENT_FIELD]) return p;
  const { [DOCUMENT_FIELD]: _document, ...start } = p.form.start;
  return { ...p, form: { ...p.form, start } };
}

export function saveProcesses(person: string, state: ProcessState, storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage): void {
  try {
    if (!state.front && !state.docked.length) storage?.removeItem(storageKey(person));
    else storage?.setItem(storageKey(person), JSON.stringify({ ...(state.front ? { front: withoutDocument(state.front) } : {}), docked: state.docked.map(withoutDocument) }));
  } catch {
    // Not kept on this device; the processes still work until the page closes.
  }
}

function isRecord(value: unknown): value is ProcessRecord {
  const p = value as ProcessRecord;
  return Boolean(p && typeof p.id === 'string' && typeof p.object === 'string' && typeof p.method === 'string' && typeof p.label === 'string' && p.values && p.progress && (!p.form || (p.form.target && p.form.start && p.form.starting && p.form.parts)));
}
