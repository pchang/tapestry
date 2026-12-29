import { useEffect, useMemo, useRef, useState } from 'react';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { RefusedError, type ObjectForm, type WholeStart } from '../data/client';
import { usePrincipal } from '../principal/PrincipalProvider';
import { ViewRenderer } from '@pablo/pack-patternfly/renderer';
import { buildRefusedView } from './composeView';
import { buildFormView, buildStartingPointView, buildWholeView, chosenStart, formNotice, formValues, isFormComplete, KEPT_PARTS, keepParts, leftOutOf, lookStylesheetOf, PARTS_OPEN, setsLook, startChoice, startValues, type FormPreview, type StartState } from './formView';

const reasonsOf = (e: unknown) => (e instanceof RefusedError ? e.reasons : [String(e)]);

/** What the form is for: a new object of a type, inside an object when given, or an existing object. */
export type FormTarget = { mode: 'create'; type: string; within?: string } | { mode: 'edit'; object: string };

/**
 * Creates or edits an object (platform spec 5.3, Creating and editing objects): the form from the gateway, a preview once
 * every required field is given, then one commit. Reports the outcome as a notice.
 */
export function ObjectFormDialog({ target, onDone, onCancel }: { target: FormTarget; onDone: (notice: ViewNode, commits: string[]) => void; onCancel: () => void }) {
  const { client, principal } = usePrincipal();
  const [form, setForm] = useState<ObjectForm>();
  const [values, setValues] = useState<Record<string, string>>({});
  const [state, setState] = useState<FormPreview>({ status: 'incomplete' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string[]>();
  // How to begin, when a skill names the ways (platform spec 3.3, Starting points).
  const [start, setStart] = useState<Record<string, string>>({});
  const [begun, setBegun] = useState(false);
  const [starting, setStarting] = useState<StartState>({ status: 'choosing' });
  // What it began from, with its parts, and what was asked to open it, so going back and on again keeps what was changed.
  const [whole, setWhole] = useState<WholeStart>();
  const [opened, setOpened] = useState<string>();
  // Which parts are kept, and which types of part are open to look at.
  const [parts, setParts] = useState<Record<string, string>>({});
  const key = JSON.stringify(target);

  useEffect(() => {
    let cancelled = false;
    const t = JSON.parse(key) as FormTarget;
    (t.mode === 'create' ? client.createForm(principal, t.type, t.within) : client.editForm(principal, t.object)).then(
      (f) => {
        if (cancelled) return;
        setForm(f);
        setValues(formValues(f));
      },
      (e: unknown) => !cancelled && setError(reasonsOf(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [client, principal, key]);

  const valuesKey = JSON.stringify(values);
  const complete = form ? isFormComplete(form, values) : false;
  const ready = Boolean(form && (!form.startingPoints?.length || begun));
  const choice = form && whole ? startChoice(form, start) : undefined;
  const fromKey = whole
    ? JSON.stringify({ ...whole.from, ...(choice && choice !== 'form' && 'blanks' in choice ? { blanks: choice.blanks } : {}), leftOut: leftOutOf(whole.parts, parts[KEPT_PARTS] ?? '') })
    : undefined;
  useEffect(() => {
    if (!form || !ready) return;
    if (!complete) {
      setState({ status: 'incomplete' });
      return;
    }
    let cancelled = false;
    setState({ status: 'checking' });
    const given = JSON.parse(valuesKey) as Record<string, string>;
    const timer = setTimeout(() => {
      (form.mode === 'create' ? client.previewCreate(principal, form.type, given, form.parent?.iri, fromKey ? JSON.parse(fromKey) : undefined) : client.previewEdit(principal, form.object!.iri, given)).then(
        (preview) => !cancelled && setState({ status: 'ready', preview }),
        (e: unknown) => !cancelled && setState({ status: 'refused', reasons: reasonsOf(e) }),
      );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, principal, form, ready, complete, valuesKey, fromKey]);

  // The sample keeps the last look the values could make while they cannot make one, such as while a color is typed.
  const lastLook = useRef<string | undefined>(undefined);
  const lookStylesheet = useMemo(() => {
    if (!form || !setsLook(form)) return undefined;
    const sheet = lookStylesheetOf(form, JSON.parse(valuesKey) as Record<string, string>);
    if (sheet) lastLook.current = sheet;
    return lastLook.current;
  }, [form, valuesKey]);

  if (error) return <ViewRenderer view={buildRefusedView(error)} host={{ onIntent: onCancel }} />;
  if (!form) return null;

  /** Opens what the chosen way begins: the template or document with its parts, or the empty form. */
  const begin = async () => {
    const chosen = startChoice(form, start);
    if (!chosen || starting.status === 'opening') return;
    const asked = JSON.stringify(chosen);
    if (asked !== opened) {
      if (chosen === 'form') {
        setWhole(undefined);
        setParts({});
        setValues(formValues(form));
      } else {
        setStarting({ status: 'opening' });
        try {
          const from = await client.startWhole(principal, form.type, chosen);
          setWhole(from);
          setParts({ [KEPT_PARTS]: from.parts.map((p) => p.key).join(' ') });
          setValues({ ...formValues(form), ...from.values });
        } catch (e) {
          setStarting({ status: 'refused', reasons: reasonsOf(e) });
          return;
        }
      }
      setOpened(asked);
    }
    setStarting({ status: 'choosing' });
    setState({ status: 'checking' });
    setBegun(true);
  };

  // Starting points (platform spec 3.3): first how to begin, then what the chosen one begins. Each step is a modal of its
  // own, by its key, so the next one opens at its top.
  if (!ready) {
    return (
      <ViewRenderer
        key="start"
        view={buildStartingPointView(form, start, starting)}
        host={{
          // The only one that runs shows as chosen to begin with.
          values: startValues(form, start),
          onField: (field, value) => {
            if (starting.status === 'opening') return;
            setStart((v) => ({ ...v, [field]: value }));
            setStarting({ status: 'choosing' });
          },
          onIntent: (intent) => (intent === 'cancel' ? onCancel() : intent === 'submit' ? void begin() : undefined),
        }}
      />
    );
  }

  const submit = async () => {
    if (state.status !== 'ready' || submitting) return;
    setSubmitting(true);
    try {
      const result =
        form.mode === 'create' ? await client.create(principal, form.type, values, form.parent?.iri, fromKey ? JSON.parse(fromKey) : undefined) : await client.edit(principal, form.object!.iri, values);
      onDone(formNotice(form, result, whole ? whole.parts.length + whole.unseen - leftOutOf(whole.parts, parts[KEPT_PARTS] ?? '').length : 0), [result.commit]);
    } catch (e) {
      setSubmitting(false);
      setState({ status: 'refused', reasons: reasonsOf(e) });
    }
  };

  // Completing a whole (design system spec 5.1): the object's fields and the parts it brings.
  if (begun) {
    return (
      <ViewRenderer
        key="complete"
        view={buildWholeView(form, chosenStart(form, start)!, whole, state, submitting, { ...values, ...parts })}
        host={{
          values: { ...values, ...parts },
          onField: (field, value) => {
            if (field === KEPT_PARTS) setParts((p) => ({ ...p, [field]: keepParts(whole!.parts, p[field] ?? '', value) }));
            else if (field.startsWith(PARTS_OPEN)) setParts((p) => ({ ...p, [field]: value }));
            else setValues((v) => ({ ...v, [field]: value }));
          },
          onIntent: (intent) => {
            if (intent === 'cancel') return onCancel();
            if (intent === 'back' && !submitting) return setBegun(false);
            if (intent === 'submit') void submit();
          },
        }}
      />
    );
  }

  return (
    <ViewRenderer
      view={buildFormView(form, state, submitting, values)}
      host={{
        values,
        lookStylesheet,
        onField: (field, value) => setValues((v) => ({ ...v, [field]: value })),
        onIntent: async (intent) => {
          if (intent === 'cancel') return onCancel();
          if (intent === 'submit') await submit();
        },
      }}
    />
  );
}
