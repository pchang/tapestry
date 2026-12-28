import { useEffect, useRef, useState } from 'react';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { ViewRenderer } from '@pablo/pack-patternfly/renderer';
import { RefusedError, type BriefingDraft, type DraftedOverview, type DraftQuestion, type ObjectSummary, type OverviewAuthoring, type OverviewPreview, type ProposedOverview } from '../data/client';
import { usePrincipal } from '../principal/PrincipalProvider';
import type { ProcessRecord, ProcessSnapshot, Progress } from '../processes/processes';
import { buildRefusedView } from './composeView';
import { answered, moved, without, withNew, withQuestion, type DraftTier } from './overviewDraft';
import { buildOverviewEditor, buildProposedOverview, OVERVIEW, questionValues, sentNotice, type OverviewPreviewState, type Shown } from './overviewView';

const reasonsOf = (e: unknown) => (e instanceof RefusedError ? e.reasons : [String(e)]);

/** How long after the last change the overview is drawn again. */
const SETTLES_AFTER = 400;

/**
 * What a model was asked for, by process, until its answer is taken up: a draft can take minutes, so it is not lost when
 * the process is set aside and taken up again.
 */
type Asked = { what: 'draft' | number; of: BriefingDraft; answer: Promise<{ drafted: DraftedOverview } | { question: DraftQuestion } | { reasons: string[] }> };
const asked = new Map<string, Asked>();

/** What the process keeps while it is set aside: the draft for each role worked on, by the role. */
const KEEP = { role: 'role', on: 'on', draft: (role: string) => `draft ${role}`, earlier: (role: string) => `earlier ${role}`, by: (role: string) => `drafted ${role}` };
const kept = <T,>(value?: string): T | undefined => {
  try {
    return value ? (JSON.parse(value) as T) : undefined;
  } catch {
    return undefined;
  }
};
const same = (a: BriefingDraft, b: BriefingDraft) => JSON.stringify([a.guidance, a.questions]) === JSON.stringify([b.guidance, b.questions]);

/**
 * Changes how a role is briefed on a type, from an object of it (platform spec 3.3, Briefings; design system spec 4.4,
 * Changing an overview). The draft is the person's own, kept with the process, until they send it for approval.
 */
export function OverviewDialog({ process, onChange, onMinimize, onDone, onCancel }: {
  process: ProcessRecord;
  onChange: (snapshot: Partial<ProcessSnapshot>) => void;
  onMinimize: () => void;
  onDone: (notice: ViewNode, commits: string[]) => void;
  onCancel: () => void;
}) {
  const { client, principal } = usePrincipal();
  const { object } = process;
  const [authoring, setAuthoring] = useState<OverviewAuthoring>();
  const [refused, setRefused] = useState<string[]>();
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [role, setRole] = useState<string | undefined>(process.values[KEEP.role]);
  const [on, setOn] = useState(process.values[KEEP.on] ?? object);
  const [show, setShow] = useState<Shown>('draft');
  const [draft, setDraft] = useState<BriefingDraft>();
  const [earlier, setEarlier] = useState<BriefingDraft>();
  const [drafted, setDrafted] = useState<Omit<DraftedOverview, 'draft'>>();
  const [open, setOpen] = useState<number>();
  const [said, setSaid] = useState('');
  const [seen, setSeen] = useState<{ draft: BriefingDraft; on: string; preview: OverviewPreview }>();
  const [preview, setPreview] = useState<OverviewPreviewState>({ status: 'checking' });
  const [asking, setAsking] = useState<'draft' | number>();
  const [failed, setFailed] = useState<{ title: string; reasons: string[] }>();
  const [sending, setSending] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // What the chosen role's overview can be made from, and the draft: the one kept for the role, or the one in use.
  useEffect(() => {
    let cancelled = false;
    client.overviewAuthoring(principal, object, role).then(
      (a) => {
        if (cancelled) return;
        const at = a.start.role;
        setAuthoring(a);
        setRole(at);
        setDraft(kept<BriefingDraft>(process.values[KEEP.draft(at)]) ?? a.start);
        setEarlier(kept(process.values[KEEP.earlier(at)]));
        setDrafted(kept(process.values[KEEP.by(at)]));
        setOpen(undefined);
        setFailed(undefined);
      },
      (e: unknown) => !cancelled && setRefused(reasonsOf(e)),
    );
    return () => {
      cancelled = true;
    };
    // What was kept is read once for each role, not each time something more is kept.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, principal, object, role]);

  const type = authoring?.type;
  useEffect(() => {
    if (!type) return;
    let cancelled = false;
    client.find(principal, type).then((found) => !cancelled && setObjects(found), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [client, principal, type]);

  // A switch of role shows the role it was until the other is read, and nothing of one is kept for the other.
  const settled = authoring && draft && authoring.start.role === role ? { authoring, draft } : undefined;
  const changed = Boolean(settled && !same(settled.draft, settled.authoring.start));
  const progress: Progress = asking === 'draft' ? { fraction: null, words: 'Drafting' } : changed ? { fraction: 0.5, words: 'Draft not sent' } : { fraction: 0, words: 'Not changed yet' };
  useEffect(() => {
    if (!settled) return;
    const at = settled.authoring.start.role;
    const put = (key: string, value?: unknown) => (value === undefined ? {} : { [key]: JSON.stringify(value) });
    const { [KEEP.draft(at)]: _draft, [KEEP.earlier(at)]: _earlier, [KEEP.by(at)]: _by, ...others } = process.values;
    onChange({ values: { ...others, [KEEP.role]: at, [KEEP.on]: on, ...(changed ? put(KEEP.draft(at), settled.draft) : {}), ...put(KEEP.earlier(at), earlier), ...put(KEEP.by(at), drafted) }, progress });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled?.authoring, draft, earlier, drafted, on, asking]);

  // The overview drawn again once the draft has settled, with what is wrong with it.
  useEffect(() => {
    if (!settled) return;
    const of = settled.draft;
    let cancelled = false;
    setPreview({ status: 'checking' });
    const timer = setTimeout(() => {
      client.previewOverview(principal, on, of).then(
        (p) => {
          if (cancelled) return;
          setSeen({ draft: of, on, preview: p });
          setPreview({ status: 'ready' });
        },
        (e: unknown) => !cancelled && setPreview({ status: 'refused', reasons: reasonsOf(e) }),
      );
    }, SETTLES_AFTER);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, principal, on, settled?.authoring, draft]);

  /** Takes up what the model was asked for, now or when the process is taken up again. */
  const takeUp = (waiting: Asked) => {
    setAsking(waiting.what);
    void waiting.answer.then((answer) => {
      if (!mounted.current || asked.get(process.id) !== waiting) return;
      asked.delete(process.id);
      setAsking(undefined);
      if ('reasons' in answer) return setFailed({ title: waiting.what === 'draft' ? 'It was not drafted' : 'The question was not changed', reasons: answer.reasons });
      if ('drafted' in answer) {
        const { draft: next, ...by } = answer.drafted;
        setEarlier(waiting.of);
        setDraft(next);
        setDrafted(by);
        setOpen(undefined);
        return;
      }
      // Put in place of the question it was asked about, wherever that is now, unless it has been changed meanwhile.
      setSaid('');
      setDraft((d) => {
        const at = d?.questions.findIndex((q) => JSON.stringify(q) === JSON.stringify(waiting.of.questions[waiting.what as number])) ?? -1;
        return d && at >= 0 ? withQuestion(d, at, answer.question) : d;
      });
    });
  };
  const askModel = (what: Asked['what'], of: BriefingDraft, answer: Promise<{ drafted: DraftedOverview } | { question: DraftQuestion }>) => {
    const waiting: Asked = { what, of, answer: answer.catch((e: unknown) => ({ reasons: reasonsOf(e) })) };
    asked.set(process.id, waiting);
    setFailed(undefined);
    takeUp(waiting);
    // Set aside meanwhile, the dock says when the answer is there.
    void waiting.answer.then((a) => !mounted.current && asked.get(process.id) === waiting && onChange({ progress: 'reasons' in a ? { fraction: 0.5, words: 'Not drafted', status: 'danger' } : { fraction: 0.5, words: 'Draft ready' } }));
  };
  const ready = Boolean(settled);
  useEffect(() => {
    const waiting = asked.get(process.id);
    if (ready && waiting && asking === undefined) takeUp(waiting);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (refused) return <ViewRenderer view={buildRefusedView(refused)} host={{ onIntent: onCancel }} />;
  if (!authoring || !draft) return null;

  const end = () => {
    asked.delete(process.id);
    onCancel();
  };
  /** What a button does to the draft. */
  const act = (what: string) => {
    const [verb, given, more] = what.split(':');
    const at = Number(given);
    if (verb === 'open') return setOpen(at);
    if (verb === 'close') return setOpen(undefined);
    if (verb === 'up' || verb === 'down') {
      const next = moved(draft, at, verb === 'up' ? -1 : 1);
      setDraft(next);
      return setOpen(next.questions.indexOf(draft.questions[at]));
    }
    if (verb === 'tier') return setDraft(withQuestion(draft, at, answered(draft.questions[at], 'tier', more, authoring.material)));
    if (verb === 'out') {
      setOpen(undefined);
      return setDraft(without(draft, at));
    }
    if (verb === 'add') {
      const added = withNew(draft, given as DraftTier);
      setDraft(added.draft);
      return setOpen(added.index);
    }
    if (verb === 'again') {
      setOpen(undefined);
      setDrafted(undefined);
      return setDraft(authoring.start);
    }
    if (verb === 'back' && earlier) {
      setDraft(earlier);
      setEarlier(undefined);
      setDrafted(undefined);
      return setOpen(undefined);
    }
    if (asking !== undefined) return;
    if (verb === 'draft') return askModel('draft', draft, client.draftOverview(principal, object, draft.role).then((d) => ({ drafted: d })));
    if (verb === 'ask' && said.trim()) return askModel(at, draft, client.redraftQuestion(principal, object, draft, at, said).then(({ question }) => ({ question })));
  };
  const opened = open !== undefined ? draft.questions[open] : undefined;

  return (
    <ViewRenderer
      view={buildOverviewEditor({
        authoring, draft, objects, on, show, preview, asking, drafted, failed, sending, changed,
        ...(opened ? { open } : {}),
        ...(seen && seen.on === on ? { seen } : {}),
        hasEarlier: Boolean(earlier),
        moved: draft.after !== authoring.start.after,
      })}
      host={{
        values: { [OVERVIEW.role]: role ?? '', [OVERVIEW.guidance]: draft.guidance, [OVERVIEW.on]: on, [OVERVIEW.show]: show, [OVERVIEW.said]: said, ...(opened ? questionValues(opened) : {}) },
        onField: (field, value) => {
          if (field === OVERVIEW.does) return act(value);
          if (field === OVERVIEW.said) return setSaid(value);
          if (field === OVERVIEW.on) return setOn(value);
          if (field === OVERVIEW.show) return setShow(value as Shown);
          if (field === OVERVIEW.guidance) return setDraft({ ...draft, guidance: value });
          // Changing the role waits for the model, whose answer is for the role it was asked for.
          if (field === OVERVIEW.role) return asking === undefined ? setRole(value) : undefined;
          if (field.startsWith(OVERVIEW.question) && opened) setDraft(withQuestion(draft, open!, answered(opened, field.slice(OVERVIEW.question.length), value, authoring.material)));
        },
        onIntent: (intent) => {
          if (intent === 'minimize') return onMinimize();
          // Closing the dialog keeps what was drafted, set aside; only Discard draft ends it.
          if (intent === 'cancel') return changed || asking !== undefined ? onMinimize() : end();
          if (intent === 'discard') return end();
          if (intent !== 'submit' || sending) return;
          setSending(true);
          client.proposeOverview(principal, object, draft).then(
            (result) => onDone(sentNotice(authoring, result), [result.commit]),
            (e: unknown) => {
              setSending(false);
              setFailed({ title: 'It was not sent', reasons: reasonsOf(e) });
            },
          );
        },
      }}
    />
  );
}

/** The overview a change set would put in use, seen on objects the person chooses, before they decide on it. */
export function ProposedOverviewDialog({ changeSet, onClose }: { changeSet: string; onClose: () => void }) {
  const { client, principal } = usePrincipal();
  const [proposed, setProposed] = useState<ProposedOverview>();
  const [refused, setRefused] = useState<string[]>();
  const [on, setOn] = useState<string>();
  const [show, setShow] = useState<Shown>('draft');
  const [seen, setSeen] = useState<OverviewPreview>();
  const [preview, setPreview] = useState<OverviewPreviewState>({ status: 'checking' });

  useEffect(() => {
    let cancelled = false;
    client.proposedOverview(principal, changeSet).then(
      (p) => {
        if (cancelled) return;
        setProposed(p);
        setOn(p.objects[0]?.iri);
        if (!p.objects.length) setPreview({ status: 'refused', reasons: ['There is nothing you may read to see it on.'] });
      },
      (e: unknown) => !cancelled && setRefused(reasonsOf(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [client, principal, changeSet]);
  useEffect(() => {
    if (!proposed || !on) return;
    let cancelled = false;
    setSeen(undefined);
    setPreview({ status: 'checking' });
    client.previewOverview(principal, on, proposed.draft).then(
      (p) => {
        if (cancelled) return;
        setSeen(p);
        setPreview({ status: 'ready' });
      },
      (e: unknown) => !cancelled && setPreview({ status: 'refused', reasons: reasonsOf(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [client, principal, proposed, on]);

  if (refused) return <ViewRenderer view={buildRefusedView(refused)} host={{ onIntent: onClose }} />;
  if (!proposed) return null;
  return (
    <ViewRenderer
      view={buildProposedOverview(proposed, { on: on ?? '', show, seen, preview })}
      host={{
        values: { [OVERVIEW.on]: on ?? '', [OVERVIEW.show]: show },
        onField: (field, value) => (field === OVERVIEW.on ? setOn(value) : field === OVERVIEW.show && setShow(value as Shown)),
        onIntent: onClose,
      }}
    />
  );
}
