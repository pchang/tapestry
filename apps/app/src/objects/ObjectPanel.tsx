import {
  Button,
  Drawer,
  DrawerActions,
  DrawerCloseButton,
  DrawerContent,
  DrawerContentBody,
  DrawerHead,
  DrawerPanelBody,
  DrawerPanelContent,
  Tooltip,
} from '@patternfly/react-core';
import ArrowLeftIcon from '@patternfly/react-icons/dist/esm/icons/arrow-left-icon';
import AngleUpIcon from '@patternfly/react-icons/dist/esm/icons/angle-up-icon';
import AngleDownIcon from '@patternfly/react-icons/dist/esm/icons/angle-down-icon';
import CompressIcon from '@patternfly/react-icons/dist/esm/icons/compress-icon';
import ExpandIcon from '@patternfly/react-icons/dist/esm/icons/expand-icon';
import { useChat } from '../chat/ChatProvider';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ViewSpec } from '@pablo/pack-patternfly/catalog';
import { RefusedError, type MethodOption, type ObjectSummary, type ObjectView } from '../data/client';
import { useNotifications } from '../notifications/NotificationsProvider';
import { usePrincipal } from '../principal/PrincipalProvider';
import { useFrontIsPage } from '../processes/ProcessHost';
import { useProcesses } from '../processes/ProcessProvider';
import { ViewRenderer } from '@pablo/pack-patternfly/renderer';
import { figureOf, PROPOSE_OVERVIEW } from '../views/briefingView';
import { ProposedOverviewDialog } from '../views/OverviewDialog';
import { buildObjectView, endKey, OBJECT_TAB_FIELD, type BriefingState, type FigureState } from '../views/objectView';
import { loadingView } from '../views/orientView';
import { useActiveRuns, useObjectList, useOpenMethod } from '../views/OrientViews';
import { useMediaQuery } from '../chrome/useMediaQuery';
import { useObjectPanel } from './ObjectPanelProvider';
import './ObjectPanel.css';

/**
 * The object panel (design system spec 4.4): PatternFly's Drawer, its panel over the content area, as in PatternFly's
 * primary-detail pattern. The content area is the drawer's content; the panel shows the object last opened.
 */
export function ObjectDrawer({ children }: { children: ReactNode }) {
  const panel = useObjectPanel();
  // A page pattern takes the view's place while it is in front, so the panel steps aside until it ends.
  const frontIsPage = useFrontIsPage();
  const isOpen = panel.stack.length > 0 && !frontIsPage;
  const content = (
    <DrawerPanelContent
      className="app-object-panel"
      widths={panel.isExpanded ? { default: 'width_100' } : { default: 'width_100', lg: 'width_75' }}
      // Escape closes the whole panel (design system spec 4.4).
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Escape' && !event.defaultPrevented) panel.close();
      }}
    >
      {panel.stack.length > 0 && <PanelInner />}
    </DrawerPanelContent>
  );
  return (
    <Drawer isExpanded={isOpen} position="end" className="app-object-drawer">
      <DrawerContent panelContent={content}>
        <DrawerContentBody hasPadding className="app-object-drawer__content">
          {children}
        </DrawerContentBody>
      </DrawerContent>
    </Drawer>
  );
}

/** No objects: the overview tab lists none. */
const NONE: ObjectSummary[] = [];

/** How long a briefing may take before its place says it is coming. */
const SLOW_AFTER = 400;

const refusals = (error: unknown) => (error instanceof RefusedError ? error.reasons : [String(error)]);

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The panel's top bar and its content, which slides as the person moves in and back (design system spec 4.4). */
function PanelInner() {
  const panel = useObjectPanel();
  const current = panel.stack.at(-1)!;
  const previous = panel.stack.at(-2);
  // What each object looked like when last shown, so the one moving out keeps its place as it slides away.
  const shown = useRef(new Map<string, { view: ViewSpec; identifier?: string }>());
  // The tab chosen on each object, so moving back returns to it.
  const [tabs, setTabs] = useState<Record<string, string>>({});
  const [leaving, setLeaving] = useState<{ object: string; view: ViewSpec; direction: 'in' | 'back' }>();
  const last = useRef(current);
  // The panel scrolls by itself, so each object it shows starts at its top, whatever the last one was scrolled to.
  const head = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    head.current?.closest('.app-object-panel')?.scrollTo?.({ top: 0 });
  }, [current]);
  useEffect(() => {
    if (last.current === current) return;
    const outgoing = last.current;
    last.current = current;
    const view = shown.current.get(outgoing)?.view;
    if (panel.moved === 'fresh' || panel.moved === 'step' || !view || prefersReducedMotion()) {
      setLeaving(undefined);
      return;
    }
    setLeaving({ object: outgoing, view, direction: panel.moved });
  }, [current, panel.moved]);

  const backTo = previous ? shown.current.get(previous)?.identifier : undefined;
  // Below lg the panel already takes the whole content area, so there is nothing to expand.
  const canExpand = useMediaQuery('(min-width: 992px)');
  const slide = panel.moved === 'in' ? 'app-slide-in-from-end' : panel.moved === 'back' ? 'app-slide-in-from-start' : '';

  return (
    <>
      <DrawerHead className="app-object-panel__head">
        <div ref={head}>
          {previous && (
            <Tooltip content={backTo ? `Back to ${backTo}` : 'Back'}>
              <Button variant="plain" icon={<ArrowLeftIcon />} aria-label={backTo ? `Back to ${backTo}` : 'Back'} onClick={panel.back} />
            </Tooltip>
          )}
        </div>
        <DrawerActions>
          {canExpand && (
            <Tooltip content={panel.isExpanded ? 'Restore' : 'Expand'}>
              <Button variant="plain" icon={panel.isExpanded ? <CompressIcon /> : <ExpandIcon />} aria-label={panel.isExpanded ? 'Restore' : 'Expand'} onClick={panel.toggleExpanded} />
            </Tooltip>
          )}
          {/* Previous and Next through the list the object was opened from, left of Close (design system spec 4.4). */}
          {panel.position && (
            <>
              <Tooltip content={panel.position.index > 0 ? `Previous, ${panel.position.index} of ${panel.position.total}` : 'This is the first in the list'}>
                <Button variant="plain" icon={<AngleUpIcon />} aria-label="Previous" isAriaDisabled={panel.position.index === 0} onClick={() => panel.step(-1)} />
              </Tooltip>
              <Tooltip content={panel.position.index < panel.position.total - 1 ? `Next, ${panel.position.index + 2} of ${panel.position.total}` : 'This is the last in the list'}>
                <Button variant="plain" icon={<AngleDownIcon />} aria-label="Next" isAriaDisabled={panel.position.index === panel.position.total - 1} onClick={() => panel.step(1)} />
              </Tooltip>
            </>
          )}
          <DrawerCloseButton onClick={panel.close} aria-label="Close" />
        </DrawerActions>
      </DrawerHead>
      <DrawerPanelBody className="app-object-panel__body">
        <div className="app-object-stage">
          {leaving && (
            <div
              className={`app-object-layer app-object-layer--leaving ${leaving.direction === 'in' ? 'app-slide-out-to-start' : 'app-slide-out-to-end'}`}
              inert
              onAnimationEnd={() => setLeaving(undefined)}
            >
              <ViewRenderer view={leaving.view} host={{ values: { [OBJECT_TAB_FIELD]: tabs[leaving.object] ?? '' } }} />
            </div>
          )}
          <div key={`${panel.stack.length} ${current}`} className={`app-object-layer ${slide}`}>
            <ObjectContent
              object={current}
              focusOnLoad
              tab={tabs[current]}
              onTab={(tab) => setTabs((t) => ({ ...t, [current]: tab }))}
              onShown={(view, identifier) => shown.current.set(current, { view, identifier })}
            />
          </div>
        </div>
      </DrawerPanelBody>
    </>
  );
}

/** One object, read through the gateway as the person, with the methods they can run on it and on what it lists. */
function ObjectContent({
  object,
  focusOnLoad,
  tab,
  onTab,
  onShown,
}: {
  object: string;
  focusOnLoad: boolean;
  tab?: string;
  onTab: (tab: string) => void;
  onShown: (view: ViewSpec, identifier: string) => void;
}) {
  const { client, principal } = usePrincipal();
  const { changes } = useNotifications();
  const processes = useProcesses();
  const panel = useObjectPanel();
  const chat = useChat();
  const [loaded, setLoaded] = useState<{ view: ObjectView; methods: MethodOption[]; related: Map<string, MethodOption[]>; editable: boolean }>();
  const [refused, setRefused] = useState<string[]>();
  const [preview, setPreview] = useState<{ building: boolean; refused?: string[] }>({ building: false });
  const [briefing, setBriefing] = useState<BriefingState>({});
  // The change set whose overview is being looked at before it is decided on.
  const [proposed, setProposed] = useState<string>();
  // The objects a figure of the briefing counts, while it is open in the overview's place (design system spec 4.4, The briefing).
  const [figure, setFigure] = useState<FigureState & { tab: string }>();
  const opened = figure?.tab === tab ? figure : undefined;
  const runs = useActiveRuns([object, processes.changes, changes]);
  // The open tab's objects are an object list like any other: cards or a list, selection and batch actions (design system spec 4.4).
  const listed = useMemo(() => (figureOf(tab) ? opened?.objects : loaded?.view.links.find((end) => endKey(end) === tab)?.objects) ?? NONE, [loaded, opened, tab]);
  const list = useObjectList(listed, `${object} ${tab ?? ''}`);
  const openMethod = useOpenMethod((target, method) => {
    if (!loaded) return undefined;
    const option = (target === loaded.view.iri ? loaded.methods : (loaded.related.get(target) ?? opened?.methods?.get(target)))?.find((m) => m.method === method);
    const summary = target === loaded.view.iri ? loaded.view : [...loaded.view.links.flatMap((l) => l.objects), ...(opened?.objects ?? [])].find((o) => o.iri === target);
    return summary && option && { object: summary, method: option };
  });

  // Read again after every commit and notification, so the panel shows the object as it now is.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const view = await client.read(principal, object);
        const listed = [...new Set(view.links.flatMap((l) => l.objects.map((o) => o.iri)))];
        const [methods, related, editBlocks] = await Promise.all([
          client.methods(principal, object),
          Promise.all(listed.map(async (o) => [o, await client.methods(principal, o)] as const)).then((entries) => new Map(entries)),
          // Edit is offered only when the person may edit the object now (platform spec 5.3).
          client.editBlocks(principal, object),
        ]);
        if (!cancelled) setLoaded({ view, methods, related, editable: editBlocks.length === 0 });
      } catch (error) {
        if (!cancelled) setRefused(refusals(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, principal, object, processes.changes, changes]);

  // Read beside the object, which never waits for it, and again after every commit, as the object is.
  useEffect(() => {
    let cancelled = false;
    const slow = window.setTimeout(() => setBriefing((b) => (b.view === undefined && !b.refused ? { slow: true } : b)), SLOW_AFTER);
    client
      .brief(principal, object)
      .then(
        async (view) => {
          if (cancelled) return;
          setBriefing({ view });
          if (!view?.verdict.mayBeWorded) return;
          // The rules' sentence stands until the model's arrives (platform spec 3.3, Never waited for), and if it cannot be asked for.
          const verdict = await client.verdict(principal, object).catch(() => null);
          if (!cancelled && verdict) setBriefing((b) => (b.view === view ? { view: { ...view, verdict: { ...verdict, mayBeWorded: true } } } : b));
        },
        (error: unknown) => !cancelled && setBriefing({ refused: refusals(error) }),
      )
      .finally(() => window.clearTimeout(slow));
    return () => {
      cancelled = true;
      window.clearTimeout(slow);
    };
  }, [client, principal, object, processes.changes, changes]);

  useEffect(() => {
    const of = figureOf(tab);
    if (!of || !tab) return;
    let cancelled = false;
    (async () => {
      try {
        const found = await client.briefingObjects(principal, object, of.key, of.part);
        const methods = new Map(await Promise.all(found.objects.map(async (o) => [o.iri, await client.methods(principal, o.iri)] as const)));
        if (!cancelled) setFigure({ tab, ...found, methods });
      } catch (error) {
        if (!cancelled) setFigure({ tab, refused: refusals(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, principal, object, tab, processes.changes, changes]);

  const spec: ViewSpec = refused
    ? {
        pattern: 'object',
        because: 'The gateway refused to read the object',
        root: { component: 'Alert', props: { variant: 'danger', title: 'This object cannot be shown', isInline: true }, children: refused.map((r) => ({ component: 'Content', props: { label: r } })) },
      }
    : loaded
      ? buildObjectView(loaded.view, { methods: loaded.methods, related: loaded.related, runs, notice: processes.notice, controls: list.controls, editable: loaded.editable, preview, briefing, ...(figureOf(tab) ? { figure: opened ?? {} } : {}) })
      : loadingView;

  useEffect(() => {
    if (loaded) onShown(spec, loaded.view.identifier);
  });

  // Focus moves to the object's heading as it is shown, so the person is told where they are.
  const frame = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  useEffect(() => {
    if (!focusOnLoad || focused.current || !(loaded || refused)) return;
    const heading = frame.current?.querySelector<HTMLElement>('h2, .pf-v6-c-alert__title');
    if (!heading) return;
    focused.current = true;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }, [focusOnLoad, loaded, refused]);

  // Opening a figure takes the button away, so focus moves to the figure's heading, and back to the button on the way out.
  const left = useRef(tab);
  // Coming back from an object, the overview's briefing is read again, so the button may not be there yet.
  const ready = figureOf(tab) ? Boolean(opened) : briefing.view !== undefined || Boolean(briefing.refused);
  useEffect(() => {
    const [from, to] = [figureOf(left.current) ? left.current : undefined, figureOf(tab) ? tab : undefined];
    if (from === to || !ready) return;
    left.current = tab;
    const target = to ? frame.current?.querySelector<HTMLElement>('h3') : frame.current?.querySelector<HTMLElement>(`[data-fills="${CSS.escape(from!)}"]`);
    if (!target) return;
    if (to) target.setAttribute('tabindex', '-1');
    target.focus();
  }, [tab, ready]);

  return (
    <div ref={frame}>
      <ViewRenderer
        view={spec}
        host={{
          ...list.host,
          values: { ...list.values, [OBJECT_TAB_FIELD]: tab ?? '' },
          onField: (field, value) => (field === OBJECT_TAB_FIELD ? onTab(value) : list.onField(field, value)),
          onIntent: list.onIntent,
          onAction: (action) =>
            action.method === PROPOSE_OVERVIEW && loaded
              ? processes.open({ object: loaded.view.iri, objectIdentifier: loaded.view.typeLabel, method: PROPOSE_OVERVIEW, label: 'Change the overview:', archetype: 'Fill in' })
              : openMethod(action.target, action.method),
          onOpen: (target, origin) => panel.moveIn(target, origin),
          onAsk: chat.askAbout,
          // Preview opens the object's preview world in a new tab (design system spec 4.4). The tab is opened at once, as the
          // click allows, and sent to the world once it is built; if it cannot be, the tab closes and the reasons are shown.
          onPreview: async (target) => {
            if (loaded?.view.previewsOverview) return setProposed(target);
            const tab = window.open('', '_blank');
            setPreview({ building: true });
            try {
              const { address } = await client.previewWorld(principal, target);
              if (tab) {
                tab.opener = null;
                tab.location.href = address;
              } else window.open(address, '_blank', 'noopener');
              setPreview({ building: false });
            } catch (error) {
              tab?.close();
              setPreview({ building: false, refused: refusals(error) });
            }
          },
          // Following a type's name shows that type's list: the panel steps aside so it is seen (design system spec 4.3, Type links).
          onList: panel.close,
        }}
      />
      {list.dialog}
      {proposed && <ProposedOverviewDialog changeSet={proposed} onClose={() => setProposed(undefined)} />}
    </div>
  );
}
