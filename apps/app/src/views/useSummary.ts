import { useEffect, useState } from 'react';
import type { ListSummary, ObjectSummary } from '../data/client';
import { useNotifications } from '../notifications/NotificationsProvider';
import { usePrincipal } from '../principal/PrincipalProvider';
import { useProcesses } from '../processes/ProcessProvider';
import { LIST_SUMMARY_FIELD, SUMMARY_CLOSED, SUMMARY_OPEN } from './summaryView';

const KEY = 'pablo.listSummary';
/** Phones, where a summary starts collapsed: below PatternFly's md breakpoint. */
const PHONE = '(max-width: 767px)';

/** Whether the summary is open: as last chosen on this device, or else open but for phones. */
function loadOpen(): string {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === SUMMARY_OPEN || kept === SUMMARY_CLOSED) return kept;
  } catch {
    // Nothing kept can be read: the default stands.
  }
  return window.matchMedia?.(PHONE).matches ? SUMMARY_CLOSED : SUMMARY_OPEN;
}

/** The summary of the list in front (platform spec 5.2, Summary of a list), read again as the list narrows or changes. */
export function useSummary(listed: ObjectSummary[], visible: ObjectSummary[], scope: string, summarized: boolean) {
  const { client, principal } = usePrincipal();
  const { changes } = useNotifications();
  const processes = useProcesses();
  const [found, setFound] = useState<{ scope: string; summary: ListSummary | null }>();
  const [open, setOpen] = useState(loadOpen);
  const all = listed.map((o) => `${o.iri} ${JSON.stringify(o.state)}`).join('|');
  const shown = visible.map((o) => o.iri).join('|');
  useEffect(() => {
    // While a list loads again it is empty for a moment, and keeps the summary it had.
    if (!summarized || !listed.length) return;
    let cancelled = false;
    client.summarizeList(principal, listed.map((o) => o.iri), visible.length < listed.length ? visible.map((o) => o.iri) : undefined).then(
      (summary) => !cancelled && setFound({ scope, summary }),
      // The list says enough without it.
      () => !cancelled && setFound({ scope, summary: null }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, principal, scope, summarized, all, shown, changes, processes.changes]);

  /** Handles the summary's own field; false for any other. */
  const onField = (field: string, value: string): boolean => {
    if (field !== LIST_SUMMARY_FIELD) return false;
    setOpen(value);
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Not kept on this device; the choice still applies until the page closes.
    }
    return true;
  };
  return { summary: found?.scope === scope ? (found.summary ?? undefined) : undefined, onField, values: { [LIST_SUMMARY_FIELD]: open } };
}
