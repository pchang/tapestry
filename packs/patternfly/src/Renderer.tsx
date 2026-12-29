import { AlertActionCloseButton, Badge, Checkbox, DropdownList, FileUpload, FileUploadHelperText, FormHelperText, HelperText, HelperTextItem, Icon, MenuToggle, MenuToggleCheckbox, SelectList, TabTitleText, type MenuToggleElement } from '@patternfly/react-core';
import { InnerScrollContainer } from '@patternfly/react-table';
import CheckCircleIcon from '@patternfly/react-icons/dist/esm/icons/check-circle-icon';
import CommentsIcon from '@patternfly/react-icons/dist/esm/icons/comments-icon';
import EllipsisHIcon from '@patternfly/react-icons/dist/esm/icons/ellipsis-h-icon';
import FilterIcon from '@patternfly/react-icons/dist/esm/icons/filter-icon';
import OutlinedCircleIcon from '@patternfly/react-icons/dist/esm/icons/outlined-circle-icon';
import PaperPlaneIcon from '@patternfly/react-icons/dist/esm/icons/paper-plane-icon';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { componentsById, type Intent, type ViewNode, type ViewSpec } from './catalog';
import { createPortal } from 'react-dom';
import { isWebAddress, validateView } from './validateView';
import { icons } from './icons';
import { library } from './library';
import './Renderer.css';

/**
 * Draws view specs with PatternFly (design system spec, sections 5.2 and 5.3).
 * Only catalog components can be drawn, and only after the whole view validates.
 */

export interface RenderHost {
  /** Runs a node's action. With no handler, actions do not run. */
  onAction?: (action: NonNullable<ViewNode['action']>, node: ViewNode) => void;
  /** Called with the reasons when a view is rejected. */
  onInvalid?: (errors: string[]) => void;
  /** The values of the fields being composed, by input name (view spec `field`). The renderer never stores them. */
  values?: Record<string, string>;
  /** Settles an assumption of a proposal (view spec `settles`): accepts it, opens its change field, sends the change, or asks for help. */
  onSettle?: (part: string, how: 'accept' | 'change' | 'send' | 'help') => void;
  /** Called when the person changes a field. */
  onField?: (field: string, value: string) => void;
  /** Called when the person presses a button with an intent, or closes a Modal (cancel). */
  onIntent?: (intent: Intent) => void;
  /** Opens a graph object in the object panel (view spec `opens`, design system spec 4.4), from the element chosen. */
  onOpen?: (object: string, origin?: HTMLElement) => void;
  /**
   * The objects chosen for a batch action (view spec `selects`, design system spec 4.3). While `selecting`, cards show
   * their select control and choosing a card chooses it; list rows always have their checkbox.
   */
  selection?: { selecting: boolean; selected: ReadonlySet<string>; onSelect: (object: string, chosen: boolean) => void };
  /** Runs a method on every chosen object (view spec `batch`). */
  onBatch?: (method: string) => void;
  /** Opens the form to create an object of a type, inside an object when given (platform spec 5.3). */
  onCreate?: (type: string, within?: string) => void;
  /** Opens the form to edit an object (platform spec 5.3). */
  onEdit?: (object: string) => void;
  /** Opens the preview world of the world description an object holds (platform spec 3.4, Many worlds). */
  onPreview?: (object: string) => void;
  /** The address of a metric's page, so a Button that shows it is a real link (platform spec 5.1, Home). */
  metricHref?: (metric: string) => string;
  /** Called when a type link is followed, so the host can step aside, as the object panel does (design system spec 4.3, Type links). */
  onList?: () => void;
  /** Where a Title or Button that lists a type links (view spec `lists`, design system spec 4.3, Home). */
  typeHref?: (type: string) => string;
  /** Where a Button that goes to Home links (view spec `goes`, design system spec 4.3, Home). */
  homeHref?: string;
  /** Starts a conversation about a graph object in the chat (view spec `asks`, design system spec 4.1, Ask about this). */
  onAsk?: (objects: string | string[]) => void;
  /** The stylesheet of the look a node drawn in a frame shows (view spec `framesLook`, design system spec 5.1, A variation's form). */
  lookStylesheet?: string;
}

/** A card in select mode: whether it is chosen, how to change that, and its title for the control's name. */
const SelectContext = createContext<{ chosen: boolean; toggle: () => void; title: string } | undefined>(undefined);

/** The text of the first CardTitle in a node, to name a card's select control. */
function cardTitle(node: ViewNode): string {
  if (node.component === 'CardTitle') return String((node.props as { label?: string } | undefined)?.label ?? '');
  for (const child of node.children ?? []) {
    const found = cardTitle(child);
    if (found) return found;
  }
  return '';
}

/** A card's round select control (design system spec 4.3): an empty circle, or a green check when chosen. A checkbox. */
function SelectCircle() {
  const select = useContext(SelectContext)!;
  return (
    <Button
      variant="plain"
      role="checkbox"
      aria-checked={select.chosen}
      aria-label={`Select ${select.title}`}
      className="app-select-circle"
      onClick={select.toggle}
      icon={
        select.chosen ? (
          <Icon status="success" size="lg">
            <CheckCircleIcon />
          </Icon>
        ) : (
          <Icon size="lg">
            <OutlinedCircleIcon />
          </Icon>
        )
      }
    />
  );
}
const { Button } = library;

/** Whether the Table being drawn has rows that choose objects, so its header gives the checkbox column a name. */
const TableSelectContext = createContext(false);

/**
 * An object table (design system spec 4.3): a real table that stays one at every width and scrolls sideways inside
 * itself when wide. Rows that choose an object start with a checkbox.
 */
function ObjectTable({ node, host }: { node: ViewNode; host: RenderHost }) {
  const { Table } = library;
  const body = node.children?.find((c) => c.component === 'Tbody');
  const selectable = Boolean(host.selection && body?.children?.some((row) => row.selects));
  return (
    <TableSelectContext.Provider value={selectable}>
      <InnerScrollContainer>
        <Table {...(node.props ?? {})} gridBreakPoint="" className="app-object-table">
          {(node.children ?? []).map((child, i) => (
            <Node key={i} node={child} host={host} />
          ))}
        </Table>
      </InnerScrollContainer>
    </TableSelectContext.Provider>
  );
}

/** A table row: in a table of objects, a checkbox cell first, named "Select" and the row's first cell. */
function TableRow({ node, host }: { node: ViewNode; host: RenderHost }) {
  const id = useId();
  const selectable = useContext(TableSelectContext);
  const { Tr, Td, Th } = library;
  const object = node.selects;
  const chosen = Boolean(object && host.selection?.selected.has(object));
  const [first, ...rest] = node.children ?? [];
  const firstCell =
    first && first.component === 'Td' ? (
      <Td {...(first.props ?? {})} id={`${id}-name`}>
        {(first.children ?? []).map((child, j) => (
          <Node key={j} node={child} host={host} />
        ))}
      </Td>
    ) : (
      first && <Node node={first} host={host} />
    );
  return (
    <Tr isRowSelected={chosen}>
      {selectable && !object && <Th screenReaderText="Select" />}
      {selectable && object && (
        <Td className="pf-v6-c-table__check">
          <span id={`${id}-select`} className="pf-v6-screen-reader">
            Select
          </span>
          <Checkbox id={`${id}-check`} aria-labelledby={`${id}-select ${id}-name`} isChecked={chosen} onChange={(_event, checked) => host.selection!.onSelect(object, checked)} />
        </Td>
      )}
      {firstCell}
      {rest.map((child, j) => (
        <Node key={j} node={child} host={host} />
      ))}
    </Tr>
  );
}

/**
 * A menu (design system spec 4.3): a … button over actions, or PatternFly's bulk select, a checkbox split with a menu and
 * the count chosen. Each item runs its method, its batch action, or its selection intent.
 */
function ActionsMenu({ node, host }: { node: ViewNode; host: RenderHost }) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const { Dropdown, DropdownItem } = library;
  const props = node.props as { 'aria-label': string; toggle?: 'actions' | 'bulk-select'; checked?: 'none' | 'some' | 'all'; count?: number };
  const run = (item: ViewNode) => {
    if (item.action) host.onAction?.(item.action, item);
    else if (item.batch) host.onBatch?.(item.batch);
    else if (item.intent) host.onIntent?.(item.intent);
  };
  const bulk = props.toggle === 'bulk-select';
  const checked = props.checked ?? 'none';
  return (
    <Dropdown
      isOpen={isOpen}
      onOpenChange={(open: boolean) => setOpen(open)}
      onSelect={() => setOpen(false)}
      popperProps={{ position: bulk ? 'left' : 'right' }}
      toggle={(ref: Ref<MenuToggleElement>) =>
        bulk ? (
          <MenuToggle
            ref={ref}
            aria-label={props['aria-label']}
            isExpanded={isOpen}
            onClick={() => setOpen((open) => !open)}
            splitButtonItems={[
              <MenuToggleCheckbox
                key="all"
                id={`${id}-checkbox`}
                aria-label={checked === 'none' ? 'Select all' : 'Select none'}
                isChecked={checked === 'all' ? true : checked === 'some' ? null : false}
                onChange={() => host.onIntent?.(checked === 'none' ? 'select-all' : 'clear-selection')}
              >
                {props.count ? `${props.count} selected` : undefined}
              </MenuToggleCheckbox>,
            ]}
          />
        ) : (
          <MenuToggle ref={ref} variant="plain" aria-label={props['aria-label']} isExpanded={isOpen} onClick={() => setOpen((open) => !open)} icon={<EllipsisHIcon />} />
        )
      }
    >
      <DropdownList>
        {(node.children ?? []).map((item, i) => (
          <DropdownItem key={i} onClick={() => run(item)}>
            {(item.props as { label: string }).label}
          </DropdownItem>
        ))}
      </DropdownList>
    </Dropdown>
  );
}

/** The values a field holds, for the controls that share one: separated by spaces. */
const valuesOf = (host: RenderHost, field: string) => (host.values?.[field] ?? '').split(' ').filter(Boolean);

/** A checkbox select (catalog Select): values in named groups behind one button, open while the person chooses. */
function SelectMenu({ node, host }: { node: ViewNode; host: RenderHost }) {
  const [isOpen, setOpen] = useState(false);
  const { Select, SelectGroup, SelectOption } = library;
  const props = node.props as { label: string; 'aria-label': string; icon?: 'filter'; count?: number };
  return (
    <Select
      role="menu"
      isOpen={isOpen}
      onOpenChange={(open: boolean) => setOpen(open)}
      isScrollable
      maxMenuHeight="24rem"
      popperProps={{ position: 'center', maxWidth: 'min(24rem, 90vw)' }}
      toggle={(ref: Ref<MenuToggleElement>) => (
        <MenuToggle
          ref={ref}
          variant="plainText"
          // With values chosen it is named by what it shows, such as Filter 2 chosen, so voice control finds it by those words.
          {...(props.count ? {} : { 'aria-label': props['aria-label'] })}
          isExpanded={isOpen}
          onClick={() => setOpen((open) => !open)}
          {...(props.icon === 'filter' ? { icon: <FilterIcon /> } : {})}
          {...(props.count ? { badge: <Badge isRead screenReaderText="chosen">{props.count}</Badge> } : {})}
        >
          {props.label}
        </MenuToggle>
      )}
    >
      {(node.children ?? []).map((group, i) => (
        <SelectGroup key={i} labelHeadingLevel="h3" label={(group.props as { label: string }).label}>
          <SelectList aria-label={(group.props as { label: string }).label}>
            {(group.children ?? []).map((option) => {
              const { label, value, count } = option.props as { label: string; value: string; count?: number };
              const chosen = option.field ? valuesOf(host, option.field) : [];
              const isSelected = chosen.includes(value);
              return (
                <SelectOption
                  key={value}
                  hasCheckbox
                  value={value}
                  isSelected={isSelected}
                  isDisabled={count === 0 && !isSelected}
                  onClick={() => option.field && host.onField?.(option.field, (isSelected ? chosen.filter((v) => v !== value) : [...chosen, value]).join(' '))}
                >
                  {label}
                  {count !== undefined && <span className="app-option-count"> ({count})</span>}
                </SelectOption>
              );
            })}
          </SelectList>
        </SelectGroup>
      ))}
    </Select>
  );
}

/**
 * A field that opens from the Ask icon (catalog TextArea `opensFrom`; design system spec 4.3, Ask about these). It opens in
 * place, one line high like a search field, and grows downward over what is below it, never pushing it.
 */
function AskField({ node, host }: { node: ViewNode; host: RenderHost }) {
  const { Button, Spinner, TextArea, Tooltip } = library;
  const { 'aria-label': name, isBusy, opensWith } = node.props as { 'aria-label': string; isBusy?: boolean; opensWith?: string };
  const open = () => {
    setOpen(true);
    if (opensWith) host.onField?.(field, opensWith);
  };
  const field = node.field ?? '';
  const value = host.values?.[field] ?? '';
  const [isOpen, setOpen] = useState(false);
  const icon = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // Focus goes back to the icon once it is drawn again.
  const refocus = useRef(false);
  const close = (returnFocus: boolean) => {
    refocus.current = returnFocus;
    setOpen(false);
    if (value) host.onField?.(field, '');
  };
  useEffect(() => {
    if (isOpen) input.current?.focus();
    else if (refocus.current) {
      refocus.current = false;
      icon.current?.focus();
    }
  }, [isOpen]);
  // As tall as its text; the stylesheet stops it at eight lines, where it scrolls.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, isOpen]);
  // Asked and answered: the host has emptied the field, so it folds back into its icon.
  const asked = useRef(false);
  useEffect(() => {
    if (isBusy) asked.current = true;
    else if (asked.current) {
      asked.current = false;
      if (!value && isOpen) close(frame.current?.contains(document.activeElement) ?? false);
    }
  });
  const send = () => {
    if (value.trim() && !isBusy && node.intent) host.onIntent?.(node.intent);
  };
  if (!isOpen) {
    return (
      <Tooltip content={name} aria="none">
        <Button ref={icon} variant="plain" className="app-ask" aria-label={name} aria-expanded={false} icon={<CommentsIcon />} onClick={open} />
      </Tooltip>
    );
  }
  return (
    <div
      ref={frame}
      className="app-ask-field"
      onBlur={(event) => {
        if (!value.trim() && !isBusy && !event.currentTarget.contains(event.relatedTarget)) close(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close(true);
      }}
    >
      <div className="app-ask-field__box">
        <TextArea
          ref={input}
          rows={1}
          resizeOrientation="none"
          aria-label={name}
          placeholder={name}
          value={value}
          onChange={(_event: unknown, text: string) => host.onField?.(field, text)}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
        />
        <div className="app-ask-field__send">
          {isBusy ? <Spinner size="md" aria-valuetext="Looking through the list" /> : <Button variant="plain" size="sm" aria-label="Send" isDisabled={!value.trim()} icon={<PaperPlaneIcon />} onClick={send} />}
        </div>
      </div>
    </div>
  );
}

/** The object the Card being drawn opens, so its title can be the card's button. */
const OpensContext = createContext<string | undefined>(undefined);
/** The address of the page a card shows, such as a metric's objects, for its title's link (design system spec 4.3, Home). */
const ShowsContext = createContext<string | undefined>(undefined);

/** What choosing the Card being drawn does, such as opening a figure's objects, so its title can be the card's button (design system spec 4.4, The briefing). */
const FillsContext = createContext<{ value: string; choose: () => void } | undefined>(undefined);

/** Clicks on these, inside an openable card, do their own thing and do not open the card's object. */
const INTERACTIVE = 'button, a, input, select, textarea, label, [role="tab"], [role="radio"], [role="checkbox"]';

/**
 * A card that opens its object (design system spec 4.4): a click anywhere on it opens the object, except on its buttons
 * and other controls. Its title is a button too, so keyboard and screen reader users open it the same way.
 */
function OpenableCard({ node, host }: { node: ViewNode; host: RenderHost }) {
  const object = node.opens;
  const selects = node.selects;
  // In select mode, choosing the card chooses it (design system spec 4.3); its title still opens it.
  const selecting = Boolean(selects && host.selection?.selecting);
  const chosen = Boolean(selects && host.selection?.selected.has(selects));
  const toggle = () => selects && host.selection?.onSelect(selects, !chosen);
  const { Card } = library;
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const control = (event.target as HTMLElement).closest(INTERACTIVE);
    if (control && event.currentTarget.contains(control)) return;
    // Selecting text in a card is not a click on it.
    if (window.getSelection()?.toString()) return;
    if (selecting) toggle();
    else if (object) host.onOpen?.(object, event.currentTarget);
  };
  const className = ['app-openable-card', chosen ? 'app-card-chosen' : ''].filter(Boolean).join(' ');
  return (
    <OpensContext.Provider value={object}>
      <SelectContext.Provider value={selecting ? { chosen, toggle, title: cardTitle(node) } : undefined}>
        <Card {...(node.props ?? {})} className={className} onClick={onClick} {...(object ? { 'data-opens': object } : {})}>
          {(node.children ?? []).map((child, i) => (
            <Node key={i} node={child} host={host} />
          ))}
        </Card>
      </SelectContext.Provider>
    </OpensContext.Provider>
  );
}

/**
 * A card that shows a page of its own, such as a metric tile opening the objects it counts (design system spec 4.3, Home):
 * choosing it anywhere goes there, and its title is the link, so it can be reached by keyboard and opened in a new tab.
 */
function ShowingCard({ node, host }: { node: ViewNode; host: RenderHost }) {
  const href = host.metricHref!(node.shows!);
  const { Card } = library;
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const control = (event.target as HTMLElement).closest(INTERACTIVE);
    if (control && event.currentTarget.contains(control)) return;
    if (window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(href, '_blank', 'noopener');
    else window.location.assign(href);
  };
  return (
    <ShowsContext.Provider value={href}>
      <Card {...(node.props ?? {})} className="app-openable-card" onClick={onClick}>
        {(node.children ?? []).map((child, i) => (
          <Node key={i} node={child} host={host} />
        ))}
      </Card>
    </ShowsContext.Provider>
  );
}

/**
 * A card that fills a field when chosen, such as a vital sign that opens the objects it counts (design system spec 4.4, The
 * briefing): choosing it anywhere does it, and its title is the button, so keyboard and screen reader users do it the same way.
 */
function FillingCard({ node, host }: { node: ViewNode; host: RenderHost }) {
  const { field, value } = node.fills!;
  const { Card } = library;
  const choose = () => host.onField?.(field, value);
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const control = (event.target as HTMLElement).closest(INTERACTIVE);
    if (control && event.currentTarget.contains(control)) return;
    if (window.getSelection()?.toString()) return;
    choose();
  };
  return (
    <FillsContext.Provider value={{ value, choose }}>
      <Card {...(node.props ?? {})} className="app-openable-card" onClick={onClick}>
        {(node.children ?? []).map((child, i) => (
          <Node key={i} node={child} host={host} />
        ))}
      </Card>
    </FillsContext.Provider>
  );
}

/** What an element scrolls in: its nearest ancestor that scrolls, or the page. */
function scrollerOf(el: Element): Element | null {
  for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/**
 * A sticky Toolbar, such as an object list's bar (design system spec 4.3), shows its shadow only once the list has
 * scrolled under it. A marker just above the bar leaves view as the bar sticks; until then the bar has no shadow.
 */
function StickyToolbar({ node, host }: { node: ViewNode; host: RenderHost }) {
  const { Toolbar } = library;
  const marker = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = marker.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      // Below the view counts as in it, however far, so the marker is out of view only above it: the bar has stuck.
      setStuck(!entry.isIntersecting);
    }, { root: scrollerOf(el), rootMargin: '0px 0px 1000000px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div ref={marker} className="app-sticky-marker" aria-hidden="true" />
      <Toolbar {...(node.props ?? {})} className={stuck ? 'app-is-stuck' : undefined}>
        {node.children?.map((child, i) => <Node key={i} node={child} host={host} />)}
      </Toolbar>
    </>
  );
}

/** Tabs bound to a field (design system spec 4.4): the chosen tab is the field's value, the first tab when it has none. */
function BoundTabs({ node, host }: { node: ViewNode; host: RenderHost }) {
  const { Tabs, Tab, Badge } = library;
  const tabs = (node.children ?? []).filter((c) => c.component === 'Tab');
  const keys = tabs.map((t) => (t.props as { eventKey: string }).eventKey);
  const chosen = node.field ? host.values?.[node.field] : undefined;
  const [own, setOwn] = useState(keys[0]);
  const active = chosen && keys.includes(chosen) ? chosen : node.field ? keys[0] : own;
  return (
    <Tabs
      {...(node.props ?? {})}
      activeKey={active}
      onSelect={(_event: unknown, key: string | number) => (node.field ? host.onField?.(node.field, String(key)) : setOwn(String(key)))}
      mountOnEnter
      unmountOnExit
    >
      {tabs.map((tab) => {
        const { eventKey, label, count } = tab.props as { eventKey: string; label: string; count?: number };
        return (
          <Tab
            key={eventKey}
            eventKey={eventKey}
            title={
              <TabTitleText>
                {label}
                {count !== undefined && (
                  <>
                    {' '}
                    <Badge isRead>{count}</Badge>
                  </>
                )}
              </TabTitleText>
            }
          >
            {(tab.children ?? []).map((child, i) => (
              <Node key={i} node={child} host={host} />
            ))}
          </Tab>
        );
      })}
    </Tabs>
  );
}

/**
 * PatternFly 6.7's Wizard never passes a name to its phone step toggle, so the toggle is always called
 * "Wizard toggle" while it shows the step, such as "2 Sign". That fails WCAG 2.5.3, label in name. Removing
 * the fixed name lets the visible text name the toggle. React does not put it back, because it believes the
 * attribute is unchanged.
 */
function WizardToggleName({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('.pf-v6-c-wizard__toggle')?.removeAttribute('aria-label');
  });
  return (
    <div ref={ref} style={{ display: 'contents' }}>
      {children}
    </div>
  );
}

/** A FormGroup's id, so the control inside it is labeled by the group's label. */
const FieldIdContext = createContext<string | undefined>(undefined);

/** Components whose PatternFly API takes `label` as a prop rather than as children. */
const LABEL_IS_PROP = new Set(['Checkbox', 'Radio', 'Switch', 'FormGroup', 'FormSelectOption']);
/** Components that need an id so their label stays connected to the control. */
const NEEDS_ID = new Set(['Checkbox', 'Radio', 'Switch', 'TextInput', 'TextArea', 'FormSelect']);
/** Controls whose value comes from the field they are bound to. */
const VALUE_FIELDS = new Set(['TextInput', 'TextArea', 'FormSelect']);

/** Components that take exactly one child element, not a list (PatternFly attaches to it). */
const SINGLE_CHILD = new Set(['Tooltip']);

/** Builds a chart's subtree directly: PatternFly charts read their children's props, so nothing may wrap them. */
function chartElement(node: ViewNode, key?: number): ReactNode {
  const Component = library[componentsById.get(node.component)!.import.export];
  return (
    <Component key={key} {...(node.props ?? {})}>
      {node.children?.map((child, i) => chartElement(child, i))}
    </Component>
  );
}

/** Width a chart is drawn at before its container is measured, such as in tests without layout. */
const UNMEASURED_CHART_WIDTH = 400;

/** A chart drawn at its container's width, re-measured as the container changes, so its text is never scaled. */
function ChartFrame({ node }: { node: ViewNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // A wrapping legend needs more height than the chart was given: PatternFly reports how much.
  const [legendExtra, setLegendExtra] = useState(0);
  const props = { ...(node.props ?? {}) } as Record<string, unknown>;
  if (props.legendAllowWrap) {
    props.legendAllowWrap = (extra: number) => setLegendExtra((current) => (current === extra ? current : extra));
    // The legend sits in the bottom padding, so the padding grows with it and the plot keeps its size.
    props.height = ((props.height as number | undefined) ?? 0) + legendExtra;
    const padding = (props.padding ?? {}) as Record<string, number>;
    props.padding = { ...padding, bottom: (padding.bottom ?? 0) + legendExtra };
  }
  const Chart = library.Chart;
  return (
    <div ref={frame}>
      <Chart {...props} width={width || UNMEASURED_CHART_WIDTH}>
        {node.children?.map((child, i) => chartElement(child, i))}
      </Chart>
    </div>
  );
}

/**
 * A selectable Card bound to a field (design system spec 5.2): a radio button named by the card's title, in a CardHeader,
 * that sets the field to the card's value.
 */
function SelectableCard({ node, host }: { node: ViewNode; host: RenderHost }) {
  const id = useId();
  const field = node.field!;
  const { value, ...props } = (node.props ?? {}) as Record<string, unknown>;
  const checked = host.values?.[field] === value;
  const title = node.children?.find((c) => c.component === 'CardTitle');
  const rest = (node.children ?? []).filter((c) => c !== title);
  const { Card, CardHeader, CardTitle } = library;
  const titleProps = { ...((title?.props ?? {}) as Record<string, unknown>) };
  const titleLabel = titleProps.label as ReactNode;
  delete titleProps.label;
  return (
    <Card {...props} id={id} isSelectable isSelected={checked}>
      <CardHeader
        selectableActions={{
          selectableActionId: `${id}-input`,
          selectableActionAriaLabelledby: `${id}-title`,
          name: field,
          variant: 'single',
          isChecked: checked,
          onChange: () => host.onField?.(field, value as string),
        }}
      >
        {title && (
          <CardTitle {...titleProps} id={`${id}-title`}>
            {titleLabel}
          </CardTitle>
        )}
      </CardHeader>
      {rest.map((child, i) => (
        <Node key={i} node={child} host={host} />
      ))}
    </Card>
  );
}

/** A file's size as a person reads it. */
function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A file's bytes as base64, read in chunks so a large file does not overflow the call stack. */
function base64Of(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** A PDF, by its type or, where the browser gives none, its name. */
const isPdf = (file: File) => file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));

/**
 * A File upload bound to a field (design system spec 5.1): one file, its name and size shown once chosen, and Clear to
 * choose another. The field holds the file as given, its name and text, which only a preview or commit sends. With
 * accept "pdf" it takes only a PDF, held as base64 with its name and size, and refuses any other file, saying why.
 */
/** Whether a chosen file is an SVG, by its type or, where the browser gives none, its name. */
function isSvg(file: File): boolean {
  return file.type === 'image/svg+xml' || (!file.type && /\.svg$/i.test(file.name));
}

/** A swatch of a hex color for a text input that holds one, such as a look's brand color: the person's value, shown. */
function Swatch({ color }: { color: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="7.5" fill={color} />
    </svg>
  );
}

function BoundFileUpload({ node, host }: { node: ViewNode; host: RenderHost }) {
  const generatedId = useId();
  const groupId = useContext(FieldIdContext);
  const [refused, setRefused] = useState<string>();
  const field = node.field!;
  const props = (node.props ?? {}) as { 'aria-label': string; isRequired?: boolean; accept?: 'pdf' | 'svg' };
  const pdf = props.accept === 'pdf';
  // An SVG is the field's value as it is, its text, such as a look's logo; its file name is only shown.
  const svg = props.accept === 'svg';
  const [svgName, setSvgName] = useState<string>();
  let chosen: { name: string; text?: string; size?: number } | undefined;
  try {
    const value = host.values?.[field];
    chosen = !value ? undefined : svg ? { name: svgName ?? 'An SVG', text: value } : (JSON.parse(value) as { name: string; text?: string; size?: number });
  } catch {
    chosen = undefined;
  }
  const size = chosen ? (chosen.size ?? new Blob([chosen.text ?? '']).size) : 0;
  return (
    <FileUpload
      id={groupId ?? generatedId}
      {...(pdf ? {} : { type: 'text' as const })}
      value={pdf ? '' : (chosen?.text ?? '')}
      filename={chosen?.name ?? ''}
      filenamePlaceholder={pdf ? 'Drag a PDF here or upload one' : svg ? 'Drag an SVG here or upload one' : 'Drag a file here or upload one'}
      filenameAriaLabel={`${props['aria-label']} file name`}
      browseButtonText="Upload"
      hideDefaultPreview
      isRequired={props.isRequired}
      {...(pdf || svg
        ? {
            dropzoneProps: {
              accept: pdf ? { 'application/pdf': ['.pdf'] } : { 'image/svg+xml': ['.svg'] },
              onDropRejected: (rejections: { file: File }[]) => {
                setRefused(`Only ${pdf ? 'a PDF' : 'an SVG'} can be uploaded: ${rejections[0]?.file.name ?? 'that file'} is not one`);
                host.onField?.(field, '');
              },
            },
          }
        : {})}
      onFileInputChange={(_event, file) => {
        if (svg) {
          if (!isSvg(file)) {
            setRefused(`Only an SVG can be uploaded: ${file.name} is not one`);
            host.onField?.(field, '');
            return;
          }
          setRefused(undefined);
          setSvgName(file.name);
          void file.text().then((text) => host.onField?.(field, text));
          return;
        }
        if (!pdf) {
          void file.text().then((text) => host.onField?.(field, JSON.stringify({ name: file.name, text })));
          return;
        }
        if (!isPdf(file)) {
          setRefused(`Only a PDF can be uploaded: ${file.name} is not one`);
          host.onField?.(field, '');
          return;
        }
        setRefused(undefined);
        void file.arrayBuffer().then((buffer) => host.onField?.(field, JSON.stringify({ name: file.name, data: base64Of(buffer), size: file.size })));
      }}
      onClearClick={() => {
        setRefused(undefined);
        host.onField?.(field, '');
      }}
    >
      {(chosen || refused) && (
        <FileUploadHelperText>
          <HelperText>
            {refused ? <HelperTextItem variant="error">{refused}</HelperTextItem> : <HelperTextItem>{`${chosen!.name}, ${fileSize(size)}`}</HelperTextItem>}
          </HelperText>
        </FileUploadHelperText>
      )}
    </FileUpload>
  );
}

// `ref` is passed through so components like Tooltip can attach to the element a node draws.
/**
 * A node drawn in a frame of its own, in the look the host gives (view spec `framesLook`; design system spec 5.1, A
 * variation's form). PatternFly declares its semantic tokens on the page's root, so a look reaches them only from a root:
 * the frame is a blank document of its own, with the page's styles copied in, the look's stylesheet after them, and the
 * node drawn into it. Nothing is fetched into it, and it is inert: a sample, which no one can tab into or press.
 */
function LookFrame({ node, host }: { node: ViewNode; host: RenderHost }) {
  const mode = node.framesLook!;
  const frame = useRef<HTMLIFrameElement>(null);
  const [parts, setParts] = useState<{ mount: HTMLElement; look: HTMLStyleElement }>();
  useEffect(() => {
    const iframe = frame.current;
    const doc = iframe?.contentDocument;
    if (!iframe || !doc) return;
    for (const sheet of document.querySelectorAll('link[rel="stylesheet"], style')) {
      if (!sheet.hasAttribute('data-look')) doc.head.appendChild(doc.importNode(sheet, true));
    }
    const look = doc.createElement('style');
    doc.head.appendChild(look);
    doc.documentElement.setAttribute('data-look', '');
    doc.documentElement.classList.add('app-look-frame-root');
    doc.documentElement.classList.toggle('pf-v6-theme-dark', mode === 'dark');
    doc.body.className = 'app-look-frame-body';
    const mount = doc.createElement('div');
    mount.className = 'app-look-frame-page';
    mount.inert = true;
    doc.body.appendChild(mount);
    setParts({ mount, look });
    // The frame is as tall as what it shows, set on the next frame so the change is not seen while the size is observed.
    let pending = 0;
    const fit = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        iframe.style.height = `${mount.scrollHeight}px`;
      });
    };
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit);
    observer?.observe(mount);
    return () => {
      cancelAnimationFrame(pending);
      observer?.disconnect();
      mount.remove();
      look.remove();
    };
  }, [mode]);
  useEffect(() => {
    if (parts) parts.look.textContent = host.lookStylesheet ?? '';
  }, [parts, host.lookStylesheet]);
  const shown: ViewNode = { ...node, framesLook: undefined };
  return (
    <>
      <iframe ref={frame} className="app-look-frame" title={`A sample in this look, in ${mode} mode`} />
      {parts && createPortal(<Node node={shown} host={{}} />, parts.mount)}
    </>
  );
}

function Node({ node, host, ref }: { node: ViewNode; host: RenderHost; ref?: Ref<unknown> }) {
  const generatedId = useId();
  const groupId = useContext(FieldIdContext);
  const opens = useContext(OpensContext);
  const shows = useContext(ShowsContext);
  const filling = useContext(FillsContext);
  const select = useContext(SelectContext);
  const entry = componentsById.get(node.component)!;
  const Component = library[entry.import.export];
  if (node.framesLook) return <LookFrame node={node} host={host} />;
  if (entry.id === 'Chart') return <ChartFrame node={node} />;
  if (entry.id === 'Card' && node.field) return <SelectableCard node={node} host={host} />;
  if (entry.id === 'FileUpload' && node.field) return <BoundFileUpload node={node} host={host} />;
  if (entry.id === 'Card' && node.shows && host.metricHref) return <ShowingCard node={node} host={host} />;
  if (entry.id === 'Card' && node.fills && host.onField) return <FillingCard node={node} host={host} />;
  if (entry.id === 'Card' && (node.opens || node.selects)) return <OpenableCard node={node} host={host} />;
  if (entry.id === 'Table') return <ObjectTable node={node} host={host} />;
  if (entry.id === 'Tr') return <TableRow node={node} host={host} />;
  if (entry.id === 'Dropdown') return <ActionsMenu node={node} host={host} />;
  if (entry.id === 'Select') return <SelectMenu node={node} host={host} />;
  if (entry.id === 'TextArea' && (node.props as { opensFrom?: string } | undefined)?.opensFrom) return <AskField node={node} host={host} />;
  if (entry.id === 'Tabs') return <BoundTabs node={node} host={host} />;
  if (entry.id === 'Toolbar' && (node.props as { isSticky?: boolean } | undefined)?.isSticky) return <StickyToolbar node={node} host={host} />;
  const { label, name, ...props } = (node.props ?? {}) as Record<string, unknown>;

  // Radios and field-bound checkboxes come in sets, so each needs its own id, not the group's.
  const inSet = entry.id === 'Radio' || (entry.id === 'Checkbox' && node.field);
  if (NEEDS_ID.has(entry.id)) props.id = !inSet && groupId ? groupId : generatedId;
  if (entry.id === 'FormGroup' && props.role !== 'radiogroup' && props.role !== 'group') props.fieldId = generatedId;
  // A progress step's title is referenced by its id, so each step needs its own (design system spec 4.4, Journey).
  if (entry.id === 'ProgressStep') {
    props.id = generatedId;
    props.titleId = `${generatedId}-title`;
  }
  // A journey is vertical below its breakpoint and horizontal from it, by PatternFly's responsive modifiers.
  if (entry.id === 'ProgressStepper' && props.horizontalFrom) {
    props.isVertical = true;
    props.className = `pf-m-horizontal-on-${props.horizontalFrom as string}`;
    delete props.horizontalFrom;
  }

  // Fields: the value comes from the host, and changes go back to it.
  const field = node.field;
  if (field && VALUE_FIELDS.has(entry.id)) {
    props.value = host.values?.[field] ?? '';
    props.onChange = (_event: unknown, value: string) => host.onField?.(field, value);
  }
  // A swatch of the color the field holds, once it is one (catalog TextInput `swatch`).
  if (entry.id === 'TextInput' && props.swatch) {
    const color = /^#?[0-9a-f]{6}$/i.test(String(props.value ?? '').trim()) ? `#${String(props.value).trim().replace(/^#/, '')}` : undefined;
    if (color) props.customIcon = <Swatch color={color} />;
    delete props.swatch;
  }
  // A field whose value is refused is described by the helper text under it, which says why (catalog HelperText).
  if (entry.id === 'TextInput' && props.validated === 'error' && groupId) props['aria-describedby'] = `${groupId}-helper`;
  if (entry.id === 'HelperText' && groupId) props.id = `${groupId}-helper`;
  // A ToggleGroupItem is chosen while its field has its value.
  if (field && entry.id === 'ToggleGroupItem') {
    const value = props.value as string;
    props.isSelected = host.values?.[field] === value;
    props.onChange = () => host.onField?.(field, value);
    delete props.value;
  }
  if (entry.id === 'ToggleGroupItem' && typeof props.icon === 'string') {
    const Svg = icons[props.icon];
    props.icon = <Svg />;
  }
  // A CardHeader in select mode carries the card's select control at its end (design system spec 4.3).
  if (entry.id === 'CardHeader' && select) props.actions = { actions: <SelectCircle />, hasNoOffset: true };
  // A Checkbox bound to a field is one of a set: the field holds the chosen values separated by spaces (design system spec 5.2).
  if (field && entry.id === 'Checkbox') {
    const value = props.value as string;
    const chosen = valuesOf(host, field);
    props.isChecked = chosen.includes(value);
    props.onChange = (_event: unknown, checked: boolean) =>
      host.onField?.(field, (checked ? [...chosen.filter((v) => v !== value), value] : chosen.filter((v) => v !== value)).join(' '));
    delete props.value;
  }
  // A Label bound to a field stands for one of its values, which its close button takes away (catalog Label `value`).
  if (field && entry.id === 'Label') {
    const value = props.value as string;
    props.onClose = () => host.onField?.(field, valuesOf(host, field).filter((v) => v !== value).join(' '));
    props.closeBtnAriaLabel = `Remove ${label as string}`;
    delete props.value;
  }
  if (field && entry.id === 'Radio') {
    const value = props.value as string;
    props.isChecked = host.values?.[field] === value;
    props.onChange = () => host.onField?.(field, value);
  }
  // An Alert that can be put away has PatternFly's close button, named for the Alert (design system spec 5.1, After every commit).
  if (entry.id === 'Alert' && node.intent === 'dismiss') {
    props.actionClose = <AlertActionCloseButton aria-label={`Close: ${props.title as string}`} onClose={() => host.onIntent?.('dismiss')} />;
  } else if (node.intent) {
    const intent = node.intent;
    props.onClick = () => host.onIntent?.(intent);
  }
  // A Modal is open while it is drawn; Escape and its close button cancel.
  if (entry.id === 'Modal') {
    props.isOpen = true;
    props.onClose = () => host.onIntent?.('cancel');
    // Full screen, Escape gives the dialog its size back, so it never closes work that fills the window (design system spec 5.1).
    if (props.isFullScreen) {
      props.className = 'app-modal--full-screen';
      props.onEscapePress = () => host.onIntent?.('expand');
    }
    delete props.isFullScreen;
  }
  // A Wizard's last Next submits; its Cancel and its header's close button cancel.
  if (entry.id === 'Wizard') {
    props.onSave = () => host.onIntent?.('submit');
    props.onClose = () => host.onIntent?.('cancel');
  }
  if (entry.id === 'WizardHeader') props.onClose = () => host.onIntent?.('cancel');
  // A web address outside the app opens in a new tab, never in place of the app, and only an http or https one is a
  // link, so a stored value never runs as script (design system spec 4.4, Overview).
  const visits = entry.id === 'Button' && node.visits !== undefined && isWebAddress(node.visits) ? node.visits : undefined;
  if (visits) {
    props.component = 'a';
    props.href = visits;
    props.target = '_blank';
    props.rel = 'noopener noreferrer';
    props.className = [props.className, 'app-web-address'].filter(Boolean).join(' ');
  }
  // A button's icon is named in the catalog and drawn from @patternfly/react-icons.
  if (entry.id === 'Button' && typeof props.icon === 'string') {
    const Svg = icons[props.icon];
    props.icon = <Svg />;
  }

  let content: ReactNode = undefined;
  // PatternFly takes a Wizard's header as a prop, not a child, and accepts only WizardStep elements as
  // children: so the steps are made here directly, and only their contents go through Node.
  // PatternFly takes a ModalHeader's actions as its help prop, drawn beside the close button.
  if (entry.id === 'ModalHeader' && node.children?.length) {
    props.help = node.children.map((child, i) => <Node key={i} node={child} host={host} />);
    content = undefined;
  } else if (entry.id === 'Wizard') {
    const header = node.children?.find((c) => c.component === 'WizardHeader');
    if (header) props.header = <Node node={header} host={host} />;
    const Step = library.WizardStep;
    content = (node.children ?? [])
      .filter((c) => c.component === 'WizardStep')
      .map((step, i) => (
        <Step key={i} {...(step.props ?? {})}>
          {(step.children ?? []).map((child, j) => (
            <Node key={j} node={child} host={host} />
          ))}
        </Step>
      ));
  } else if (node.children?.length) {
    const children = node.children;
    content = SINGLE_CHILD.has(entry.id)
      ? <Node node={children[0]} host={host} />
      : children.map((child, i) => <Node key={i} node={child} host={host} />);
  }
  if (ref) props.ref = ref;
  if (entry.id === 'Icon') {
    const Svg = icons[name as string];
    content = <Svg />;
    // A named icon is an image to assistive technology; an unnamed one is decoration.
    if (props['aria-label']) props.role = 'img';
    else props['aria-hidden'] = true;
  } else if (label !== undefined) {
    if (LABEL_IS_PROP.has(entry.id)) props.label = label;
    // Text led by an inline link, such as the greeting's count of items: the link, then the rest of the sentence.
    // One that ends with a cue, such as that a model worded it, has it after.
    else if (entry.id === 'Content' && content !== undefined) content = node.children?.[0]?.component === 'Tooltip' ? <>{label as ReactNode} {content}</> : <>{content} {label as ReactNode}</>;
    else content = label as ReactNode;
  }
  // Said to assistive technology too, as the icon says it to the eye.
  if (visits) content = <>{content}{' '}<span className="pf-v6-screen-reader">(opens in a new tab)</span></>;
  if (entry.id === 'Radio') props.name = name;

  if (node.action && host.onAction) {
    const action = node.action;
    props.onClick = () => host.onAction!(action, node);
  }
  // A grid that follows its own room is measured by a box around it (view spec Grid.isFitted).
  const isFitted = entry.id === 'Grid' && Boolean(props.isFitted);
  if (entry.id === 'Grid') delete props.isFitted;
  if (isFitted) props.style = { '--app-fitted--Items': node.children?.length ?? 1 };
  if (entry.id === 'GridItem' && props.staysInView !== undefined) {
    if (props.staysInView) props.className = 'app-stays-in-view';
    delete props.staysInView;
  }
  // A button for something chosen and taken away with it, such as a part of a list's summary (view spec Button.isChosen).
  if (entry.id === 'Button' && props.isChosen !== undefined) {
    props['aria-pressed'] = props.isChosen;
    if (props.isChosen) props.className = [props.className, 'app-chosen'].filter(Boolean).join(' ');
    delete props.isChosen;
  }
  // An ExpandableSection bound to a field is open while the field holds "open", so whoever keeps the field keeps it open or not.
  if (field && entry.id === 'ExpandableSection') {
    props.isExpanded = host.values?.[field] === 'open';
    props.onToggle = (_event: unknown, isExpanded: boolean) => host.onField?.(field, isExpanded ? 'open' : 'closed');
  }
  // The part of a chart this button or text stands for: a swatch of its color before its label (chartColor).
  if ((entry.id === 'Button' || entry.id === 'Content') && props.chartColor) {
    content = <><span className="app-swatch" aria-hidden="true" style={{ backgroundColor: props.chartColor as string }} />{content}</>;
    delete props.chartColor;
  }
  if (entry.id === 'Button' && node.batch) {
    const method = node.batch;
    props.onClick = () => host.onBatch?.(method);
  }
  if (entry.id === 'Button' && node.creates) {
    const type = node.creates;
    const within = node.within;
    props.onClick = () => host.onCreate?.(type, within);
  }
  if (entry.id === 'Button' && node.shows && host.metricHref) {
    props.component = 'a';
    props.href = host.metricHref(node.shows);
  }
  if (entry.id === 'Button' && node.lists && host.typeHref) {
    props.component = 'a';
    props.href = host.typeHref(node.lists);
    // The list is where the link goes; the host may step aside to show it, as the object panel does.
    props.onClick = () => host.onList?.();
  }
  // Outlined, to stand out in a row of cards (view spec Card.isHighlighted).
  if (entry.id === 'Card' && props.isHighlighted) {
    props.className = [props.className, 'app-highlighted'].filter(Boolean).join(' ');
    delete props.isHighlighted;
  }
  // The room of some lines, kept whatever the text takes (view spec Content.holdsLines).
  if (entry.id === 'Content' && props.holdsLines) {
    props.style = { minBlockSize: `${props.holdsLines as number}lh` };
    delete props.holdsLines;
  }
  // Quieter text, in the subtle text color (view spec Content.isSubtle).
  if (entry.id === 'Content' && props.isSubtle) {
    props.className = [props.className, 'app-subtle'].filter(Boolean).join(' ');
    delete props.isSubtle;
  }
  // A heading that marks a place on the page can take focus when a link jumps to it (design system spec 4.3, The greeting).
  if (entry.id === 'Title' && node.anchor) {
    props.id = `app-anchor-${node.anchor}`;
    props.tabIndex = -1;
    props.className = [props.className, 'app-anchor'].filter(Boolean).join(' ');
  }
  if (entry.id === 'Button' && node.jumpsTo) {
    const target = `app-anchor-${node.jumpsTo}`;
    props.onClick = () => {
      const heading = document.getElementById(target);
      if (!heading) return;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      heading.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      heading.focus({ preventScroll: true });
    };
  }
  if (entry.id === 'Button' && node.goes === 'home' && host.homeHref) {
    props.component = 'a';
    props.href = host.homeHref;
  }
  if (entry.id === 'Button' && node.edits) {
    const object = node.edits;
    props.onClick = () => host.onEdit?.(object);
  }
  if (entry.id === 'Button' && node.fills) {
    const { field: filled, value } = node.fills;
    // Marked, so focus can come back to the button once what it opened is left (design system spec 4.4, The briefing).
    props['data-fills'] = value;
    props.onClick = () => host.onField?.(filled, value);
  }
  if (entry.id === 'Button' && node.settles) {
    const { part, how } = node.settles;
    props.onClick = () => host.onSettle?.(part, how);
  }
  if (entry.id === 'Button' && node.previews) {
    const object = node.previews;
    props.onClick = () => host.onPreview?.(object);
  }
  if (entry.id === 'Button' && node.asks) {
    const object = node.asks;
    props.onClick = () => host.onAsk?.(object);
    // Ask about this is the way into the AI about the work, so it is in the brand color (design system spec 1, Visual style).
    props.className = [props.className, 'app-ask'].filter(Boolean).join(' ');
  }
  if (entry.id === 'Button' && node.opens) {
    const object = node.opens;
    // Marked, so the object panel can step through the list it was opened from (design system spec 4.4, Previous and Next).
    props['data-opens'] = object;
    props.onClick = (event: MouseEvent<HTMLElement>) => host.onOpen?.(object, event.currentTarget);
  }
  // In a card that opens its object, the title is the card's button.
  if (entry.id === 'CardTitle' && opens && content !== undefined) {
    const Button = library.Button;
    content = (
      <Button variant="link" isInline className="app-card-open" onClick={(event: MouseEvent<HTMLElement>) => host.onOpen?.(opens, event.currentTarget.closest<HTMLElement>('.app-openable-card') ?? undefined)}>
        {content}
      </Button>
    );
  }

  // In a card that fills a field, too.
  if (entry.id === 'CardTitle' && filling && content !== undefined) {
    const Button = library.Button;
    content = (
      <Button variant="link" isInline className="app-card-open" data-fills={filling.value} onClick={filling.choose}>
        {content}
      </Button>
    );
  }

  // A heading that lists a type is a link to that list, set as the heading it is (design system spec 4.3, Home).
  if (entry.id === 'Title' && node.lists && host.typeHref && content !== undefined) {
    const Button = library.Button;
    content = (
      <Button variant="link" isInline component="a" href={host.typeHref(node.lists)} className="app-card-open app-title-link">
        {content}
      </Button>
    );
  }

  // In a card that shows a page, the title is the link to it.
  if (entry.id === 'CardTitle' && shows && content !== undefined) {
    const Button = library.Button;
    content = (
      <Button variant="link" isInline component="a" href={shows} className="app-card-open">
        {content}
      </Button>
    );
  }

  // Void elements, such as inputs and dividers, must get no children at all.
  let element = content === undefined ? <Component {...props} /> : <Component {...props}>{content}</Component>;
  if (entry.id === 'Wizard') element = <WizardToggleName>{element}</WizardToggleName>;
  if (isFitted) element = <div className="app-fitted">{element}</div>;
  // Under a field, helper text sits in the form's own helper text area, spaced as PatternFly spaces it.
  if (entry.id === 'HelperText' && groupId) element = <FormHelperText>{element}</FormHelperText>;
  return entry.id === 'FormGroup' && props.fieldId ? <FieldIdContext.Provider value={generatedId}>{element}</FieldIdContext.Provider> : element;
}

export function ViewRenderer({ view, host = {} }: { view: ViewSpec; host?: RenderHost }) {
  const result = useMemo(() => validateView(view), [view]);
  if (!result.valid) {
    console.error('View rejected', result.errors);
    host.onInvalid?.(result.errors);
    return null;
  }
  return <Node node={view.root} host={host} />;
}
