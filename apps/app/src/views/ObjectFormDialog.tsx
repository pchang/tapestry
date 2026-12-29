import { useEffect, useMemo, useRef, useState } from 'react';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { RefusedError, type ObjectForm } from '../data/client';
import { useMediaQuery } from '../chrome/useMediaQuery';
import { usePrincipal } from '../principal/PrincipalProvider';
import { DOCUMENT_FIELD, returningValues, type FormTarget, type FormWork, type ProcessChange, type ProcessRecord } from '../processes/processes';
import { ViewRenderer } from '@pablo/pack-patternfly/renderer';
import { buildRefusedView, type FormSize } from './composeView';
import { buildFormView, buildStartingPointView, buildWholeView, chosenStart, formNotice, formProgress, formTitle, formValues, isFormComplete, KEPT_PARTS, keepParts, leftOutOf, lookStylesheetOf, PARTS_OPEN, setsLook, startChoice, startValues, type FormPreview } from './formView';

const reasonsOf = (e: unknown) => (e instanceof RefusedError ? e.reasons : [String(e)]);

/**
 * Creates or edits an object (platform spec 5.3, Creating and editing objects): the form from the gateway, a preview once
 * every required field is given, then one commit. Reports the outcome as a notice. What the person has given lives in its
 * process, never here, so setting it aside loses nothing and a document goes on being read while it waits in the dock.
 */
export function ObjectFormDialog({ process, work, onChange, onMinimize, onDone, onCancel }: {
  process: ProcessRecord;
  work: FormWork;
  onChange: (change: ProcessChange) => void;
  onMinimize: () => void;
  onDone: (notice: ViewNode, commits: string[]) => void;
  onCancel: () => void;
}) {
  const { client, principal } = usePrincipal();
  const [form, setForm] = useState<ObjectForm>();
  const [state, setState] = useState<FormPreview>({ status: 'incomplete' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string[]>();
  const { values } = process;
  const { start, starting, begun, whole, opened, parts } = work;
  const key = JSON.stringify(work.target);
  // Below lg the modal already takes nearly the whole screen, so there is nothing to expand (design system spec 5.1).
  const canExpand = useMediaQuery('(min-width: 992px)');
  const size: FormSize | undefined = canExpand ? (work.isFullScreen ? 'full' : 'standard') : undefined;

  /** Changes the form's work from what it is when the change lands, whether or not it is in front by then. */
  const change = (next: (w: FormWork) => Partial<FormWork>) => onChange((p) => ({ form: { ...p.form!, ...next(p.form!) } }));
  const setValue = (field: string, value: string) => onChange((p) => ({ values: { ...p.values, [field]: value } }));
  const setPart = (field: string, value: string) => change((w) => ({ parts: { ...w.parts, [field]: value } }));

  useEffect(() => {
    let cancelled = false;
    const t = JSON.parse(key) as FormTarget;
    (t.mode === 'create' ? client.createForm(principal, t.type, t.within) : client.editForm(principal, t.object)).then(
      (f) => {
        if (cancelled) return;
        const now = formValues(f);
        onChange((p) => ({ values: returningValues(p.form!.base ?? {}, p.values, now), form: { ...p.form!, base: now } }));
        setForm(f);
      },
      (e: unknown) => !cancelled && setError(reasonsOf(e)),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, principal, key]);

  const valuesKey = JSON.stringify(values);
  const complete = form ? isFormComplete(form, values) : false;
  // A way that has since gone, such as one its skill no longer names, is chosen again.
  const from = form && begun ? chosenStart(form, start) : undefined;
  const ready = Boolean(form && (!form.startingPoints?.length || from));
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

  // What the dock calls it, and how far along it is (design system spec 5.1, Setting a process aside).
  const said = form ? JSON.stringify({ title: formTitle(form, values), progress: formProgress(form, work, values, state) }) : undefined;
  useEffect(() => {
    if (said) onChange(JSON.parse(said));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said]);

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
    const isDocument = chosen !== 'form' && 'file' in chosen;
    // Another document clears what was opened, so its name is enough to tell it by.
    const asked = JSON.stringify(isDocument ? { file: chosen.file.name } : chosen);
    if (asked === opened) return change(() => ({ starting: { status: 'choosing' }, begun: true }));
    if (chosen === 'form') {
      onChange((p) => ({ values: formValues(form), form: { ...p.form!, whole: undefined, parts: {}, opened: asked, starting: { status: 'choosing' }, begun: true } }));
      return;
    }
    change(() => ({ starting: { status: 'opening' } }));
    try {
      const opens = await client.startWhole(principal, form.type, chosen);
      onChange((p) => ({
        values: { ...formValues(form), ...opens.values },
        form: { ...p.form!, whole: opens, parts: { [KEPT_PARTS]: opens.parts.map((part) => part.key).join(' ') }, opened: asked, starting: { status: 'choosing' }, begun: true },
        // For the dock, when it was set aside meanwhile.
        progress: { fraction: 0.5, words: isDocument ? 'Read, ready to review' : 'Ready to review' },
      }));
    } catch (e) {
      onChange((p) => ({ form: { ...p.form!, starting: { status: 'refused', reasons: reasonsOf(e) } }, progress: { fraction: 0, words: 'Could not be started', status: 'danger' } }));
    }
  };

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

  const onIntent = (intent: string) => {
    if (intent === 'cancel') return onCancel();
    if (intent === 'expand') return change((w) => ({ isFullScreen: !w.isFullScreen }));
    // While it is being saved it stays in front, so it cannot be brought back and saved twice.
    if (submitting) return;
    if (intent === 'minimize') return onMinimize();
    if (intent === 'back') return change(() => ({ begun: false }));
    if (intent === 'submit') void (ready ? submit() : begin());
  };

  // Starting points (platform spec 3.3): first how to begin, then what the chosen one begins. Each step is a modal of its
  // own, by its key, so the next one opens at its top.
  if (!ready) {
    return (
      <ViewRenderer
        key="start"
        view={buildStartingPointView(form, start, starting, size)}
        host={{
          // The only one that runs shows as chosen to begin with.
          values: startValues(form, start),
          onField: (field, value) => {
            if (starting.status === 'opening') return;
            change((w) => ({ start: { ...w.start, [field]: value }, starting: { status: 'choosing' }, ...(field === DOCUMENT_FIELD ? { opened: undefined } : {}) }));
          },
          onIntent,
        }}
      />
    );
  }

  // Completing a whole (design system spec 5.1): the object's fields and the parts it brings.
  if (from) {
    return (
      <ViewRenderer
        key="complete"
        view={buildWholeView(form, from, whole, state, submitting, { ...values, ...parts }, size)}
        host={{
          values: { ...values, ...parts },
          onField: (field, value) => {
            if (field === KEPT_PARTS) change((w) => ({ parts: { ...w.parts, [field]: keepParts(w.whole!.parts, w.parts[field] ?? '', value) } }));
            else if (field.startsWith(PARTS_OPEN)) setPart(field, value);
            else setValue(field, value);
          },
          onIntent,
        }}
      />
    );
  }

  return <ViewRenderer view={buildFormView(form, state, submitting, values, size)} host={{ values, lookStylesheet, onField: setValue, onIntent }} />;
}
