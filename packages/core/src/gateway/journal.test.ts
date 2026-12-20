// @vitest-environment node
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { GatewayError } from './gateway';
import { openGateway as openTemplateGateway } from './node';
import { LIFE_SCIENCES, openGateway } from '../test/lifeSciences';
import { ChangedJournalError, JournalError, StaleJournalError } from './journal';

// Each test restarts the gateway, which replays the journal and validates a commit or two.
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const elena = { person: `${NS.d}person-elena` };
const ben = { person: `${NS.d}person-ben` };

let dir: string;
const journalPath = () => join(dir, 'journal.jsonl');
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const fresh = () => {
  dir = mkdtempSync(join(tmpdir(), 'tapestry-journal-'));
  return openGateway(journalPath());
};
const lines = () => readFileSync(journalPath(), 'utf8').split('\n').filter(Boolean);

describe('persistence (platform spec 3.4)', () => {
  it('keeps every commit and its history across a restart', async () => {
    const first = fresh();
    await first.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    await first.commit(elena, 'QE-1', ls('StartInvestigation'), { investigator: 'person-elena' });

    const restarted = openGateway(journalPath());
    expect(restarted.read(elena, 'B-002').state.Quality).toBe('quarantined');
    expect(restarted.read(elena, 'QE-1').state.Status).toBe('investigating');
    expect(restarted.commits().map((c) => c.method)).toEqual([ls('QuarantineBatch'), ls('StartInvestigation')]);

    // New commits continue the numbering and the chain.
    const next = await restarted.commit(elena, 'QE-1', ls('AssignCAPA'), { owner: 'person-elena', action: 'Requalify the line' });
    expect(next.commit).toBe(`${NS.d}commit/3`);
    expect(openGateway(journalPath()).read(elena, next.created[0]).state.Status).toBe('planned');
  });

  it('keeps the audit trail of personal-data reads', () => {
    fresh().read(ben, 'PT-03');
    expect(openGateway(journalPath()).reads().map((r) => r.object)).toEqual([`${NS.d}PT-03`]);
  });

  it('writes nothing for a refused commit', async () => {
    const gateway = fresh();
    await expect(gateway.commit(elena, 'B-002', ls('ReleaseBatch'), { reviewer: 'person-elena' })).rejects.toBeInstanceOf(GatewayError);
    expect(lines()).toHaveLength(1); // genesis only
  });

  it('refuses to start when any past entry was changed', async () => {
    const gateway = fresh();
    await gateway.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    await gateway.commit(elena, 'QE-1', ls('StartInvestigation'), { investigator: 'person-elena' });
    const tampered = lines();
    tampered[1] = tampered[1].replace('quarantined', 'released');
    writeFileSync(journalPath(), `${tampered.join('\n')}\n`);
    expect(() => openGateway(journalPath())).toThrow(
      new ChangedJournalError(`Entry 1 of the journal ${journalPath()} does not match its fingerprint. The journal may have been changed.`, journalPath()),
    );
  });

  it('refuses to start when an entry was removed', async () => {
    const gateway = fresh();
    await gateway.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    await gateway.commit(elena, 'QE-1', ls('StartInvestigation'), { investigator: 'person-elena' });
    const [genesis, , second] = lines();
    writeFileSync(journalPath(), `${genesis}\n${second}\n`);
    expect(() => openGateway(journalPath())).toThrow(ChangedJournalError);
  });

  it('refuses to replay a journal onto a different seed graph', () => {
    fresh();
    expect(() => openGateway(journalPath(), { extraTurtle: ['<urn:x> <urn:y> <urn:z> .'] })).toThrow(
      new StaleJournalError(`The journal ${journalPath()} was written on a different ontology or seed graph. Replaying it would give a wrong state.`, journalPath()),
    );
  });

  it('refuses to replay a journal onto a different ontology, with the seed unchanged', () => {
    dir = mkdtempSync(join(tmpdir(), 'tapestry-journal-'));
    // A copy of the template's ontology, so the model can change while its seed graph stays as it was.
    const template = { ...LIFE_SCIENCES, ontologyDir: join(dir, 'ontology') };
    cpSync(LIFE_SCIENCES.ontologyDir, template.ontologyDir, { recursive: true });
    openTemplateGateway(journalPath(), template);
    expect(() => openTemplateGateway(journalPath(), template)).not.toThrow();
    appendFileSync(join(template.ontologyDir, 'changed.ttl'), `<${NS.ls}Changed> a <http://www.w3.org/2000/01/rdf-schema#Class> .\n`);
    expect(() => openTemplateGateway(journalPath(), template)).toThrow(StaleJournalError);
  });

  it('names the journal it refuses', () => {
    fresh();
    try {
      openGateway(journalPath(), { extraTurtle: ['<urn:x> <urn:y> <urn:z> .'] });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(JournalError);
      expect((error as JournalError).path).toBe(journalPath());
    }
  });
});

describe('setting a stale journal aside (platform spec 3.4, Persistence)', () => {
  const changedSeed = ['<urn:x> <urn:y> <urn:z> .'];
  const at = new Date('2026-12-20T14:42:46.123Z');

  it('renames a stale journal beside itself, unchanged, and starts again from the seed', async () => {
    const first = fresh();
    await first.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    const before = readFileSync(journalPath(), 'utf8');

    const told: string[] = [];
    const restarted = openGateway(journalPath(), { extraTurtle: changedSeed, setAsideStaleJournal: true, onSetAside: (to) => told.push(to), now: () => at });
    const setAside = join(dir, 'journal.set-aside-20261220T144246Z.jsonl');
    expect(told).toEqual([setAside]);
    expect(readFileSync(setAside, 'utf8')).toBe(before);
    expect(restarted.commits()).toEqual([]);
    expect(restarted.read(elena, 'B-002').state.Quality).not.toBe('quarantined');
    // The new journal builds on the new seed, so the next start replays it.
    expect(lines()).toHaveLength(1);
    expect(() => openGateway(journalPath(), { extraTurtle: changedSeed })).not.toThrow();
  });

  it('never sets aside over another file', () => {
    fresh();
    openGateway(journalPath(), { extraTurtle: changedSeed, setAsideStaleJournal: true, now: () => at });
    openGateway(journalPath(), { setAsideStaleJournal: true, now: () => at });
    expect(readdirSync(dir).sort()).toEqual(['journal.jsonl', 'journal.set-aside-20261220T144246Z-2.jsonl', 'journal.set-aside-20261220T144246Z.jsonl']);
  });

  it('leaves a journal written on the same ontology and seed where it is', async () => {
    const first = fresh();
    await first.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    const told: string[] = [];
    const restarted = openGateway(journalPath(), { setAsideStaleJournal: true, onSetAside: (to) => told.push(to) });
    expect(told).toEqual([]);
    expect(restarted.commits()).toHaveLength(1);
    expect(readdirSync(dir)).toEqual(['journal.jsonl']);
  });

  it('never sets aside a changed journal, even when asked', async () => {
    const gateway = fresh();
    await gateway.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    const tampered = lines();
    tampered[1] = tampered[1].replace('quarantined', 'released');
    writeFileSync(journalPath(), `${tampered.join('\n')}\n`);
    expect(() => openGateway(journalPath(), { extraTurtle: changedSeed, setAsideStaleJournal: true })).toThrow(ChangedJournalError);
    expect(readdirSync(dir)).toEqual(['journal.jsonl']);
    expect(existsSync(journalPath())).toBe(true);
  });
});

describe('one commit at a time', () => {
  it('runs simultaneous commits in turn, so the second sees the first', async () => {
    const gateway = fresh();
    const results = await Promise.allSettled([
      gateway.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'First' }),
      gateway.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Second' }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(((results[1] as PromiseRejectedResult).reason as GatewayError).reasons).toEqual(['Quality is not pending or released']);
    expect(lines()).toHaveLength(2);
  });

  it('never shows a reader a commit that has not finished', async () => {
    const gateway = fresh();
    const pending = gateway.commit(elena, 'B-002', ls('QuarantineBatch'), { reason: 'Deviation' });
    expect(gateway.read(elena, 'B-002').state.Quality).toBe('pending');
    await pending;
    expect(gateway.read(elena, 'B-002').state.Quality).toBe('quarantined');
  });
});
