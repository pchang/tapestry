import { useEffect, useMemo, useRef, useState } from 'react';
import { RefusedError, type AskResult, type ListAttribute, type ObjectSummary } from '../data/client';
import { useNotifications } from '../notifications/NotificationsProvider';
import { usePrincipal } from '../principal/PrincipalProvider';
import { useProcesses } from '../processes/ProcessProvider';
import { LIST_ASK_FIELD, LIST_ASKED_FIELD, LIST_FILTER_FIELD, isNarrowed, narrowed, pluralOf, shownOf, token, type Asked, type Narrowing } from './narrowing';

/** The most objects the gateway narrows or asks of at once (platform spec 5.2, Within a list). */
const MOST = 500;
const NO_VALUES: ReadonlySet<string> = new Set();

/** What an answer means for the list: which objects stay, and what to say (design system spec 4.3, Narrowing the list). */
export function askedOf(question: string, result: AskResult, listed: ObjectSummary[]): Asked {
  const present = new Set(listed.map((o) => o.iri));
  if (result.answer) {
    const { answer } = result;
    const found = answer.status === 'answered' ? answer.cited.map((o) => o.iri).filter((o) => present.has(o)) : [];
    return {
      question,
      ...(found.length ? { found: new Set(found) } : {}),
      matched: {},
      said: answer.text.split(/\n+/).map((p) => p.trim()).filter(Boolean),
      by: `Answered by ${answer.model}.`,
    };
  }
  const results = (result.search?.results ?? []).filter((r) => present.has(r.object.iri));
  return {
    question,
    ...(results.length ? { found: new Set(results.map((r) => r.object.iri)) } : {}),
    matched: Object.fromEntries(results.filter((r) => r.matched.length).map((r) => [r.object.iri, `Matched: ${r.matched.join(' · ')}`])),
    said: results.length ? [] : [`Nothing in these ${pluralOf(listed)} matches “${question}”.`],
    ...(result.searched ? { by: result.searched } : {}),
  };
}

/**
 * Narrowing the list in front (design system spec 4.3): Filter's attributes, read from the gateway for these objects, and
 * questions asked of them. `scope` names the list, so going to another one starts afresh while a change to this one does not.
 */
export function useNarrowing(listed: ObjectSummary[], scope: string) {
  const { client, principal } = usePrincipal();
  const { changes } = useNotifications();
  const processes = useProcesses();
  const [attributes, setAttributes] = useState<ListAttribute[]>([]);
  const [chosen, setChosen] = useState(NO_VALUES);
  const [asked, setAsked] = useState<Asked>();
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState('');
  // Counts the questions, so an answer that comes after its question was taken away, or after another, is left out.
  const turn = useRef(0);

  const clear = () => {
    turn.current += 1;
    setChosen(NO_VALUES);
    setAsked(undefined);
    setAsking(false);
  };
  useEffect(() => {
    clear();
    setDraft('');
  }, [scope, principal]);

  const askable = listed.length > 1 && listed.length <= MOST;
  // The objects and where they stand: what can be narrowed changes with either.
  const key = listed.map((o) => `${o.iri} ${JSON.stringify(o.state)}`).join('|');
  useEffect(() => {
    // While a list loads again it is empty for a moment; what it is narrowed by waits for it.
    if (!listed.length) return;
    if (!askable) return setAttributes([]);
    let cancelled = false;
    client.describeList(principal, listed.map((o) => o.iri)).then(
      (found) => {
        if (cancelled) return;
        setAttributes(found);
        // A value no listed object has any more narrows nothing.
        const offered = new Set(found.flatMap((a) => a.values.map((v) => token(a.key, v.value))));
        setChosen((c) => ([...c].every((v) => offered.has(v)) ? c : new Set([...c].filter((v) => offered.has(v)))));
      },
      () => !cancelled && setAttributes([]),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, principal, key, askable, changes, processes.changes]);

  const narrowing: Narrowing = useMemo(() => ({ attributes, chosen, asking, askable, ...(asked ? { asked } : {}) }), [attributes, chosen, asked, asking, askable]);
  const visible = useMemo(() => narrowed(listed, narrowing), [listed, narrowing]);

  const ask = async () => {
    const question = draft.trim();
    if (!question || asking) return;
    const mine = (turn.current += 1);
    setAsking(true);
    let answer: Asked;
    try {
      answer = askedOf(question, await client.ask(principal, question, [], [], listed.map((o) => o.iri)), listed);
    } catch (error) {
      answer = { question, matched: {}, said: error instanceof RefusedError ? error.reasons : [String(error)] };
    }
    if (mine !== turn.current) return;
    setAsking(false);
    setAsked(answer);
    // The question is now a label under the bar, and its field folds away, so it never covers what was said.
    setDraft('');
  };

  /** Handles this list's fields; false for any other. */
  const onField = (field: string, value: string): boolean => {
    if (field === LIST_FILTER_FIELD) setChosen(new Set(value.split(' ').filter(Boolean)));
    else if (field === LIST_ASKED_FIELD) setAsked(undefined);
    else if (field === LIST_ASK_FIELD) {
      setDraft(value);
      // Put another way, a question that found nothing is over; and closing the field takes back one still being asked.
      if (value && asked && !asked.found) setAsked(undefined);
      if (!value && asking) {
        turn.current += 1;
        setAsking(false);
      }
    } else return false;
    return true;
  };
  const values = { [LIST_FILTER_FIELD]: [...chosen].join(' '), [LIST_ASK_FIELD]: draft, [LIST_ASKED_FIELD]: asked ? 'asked' : '' };
  // Said to assistive technology as the list narrows, wherever focus is.
  const said = asking ? '' : [...(isNarrowed(narrowing) ? [shownOf(visible.length, listed)] : []), ...(asked?.said ?? [])].join('. ');
  return { narrowing, visible, onField, ask, clear, values, said };
}
