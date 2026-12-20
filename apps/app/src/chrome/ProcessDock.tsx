import { Button, Card, CardBody, Content, ExpandableSection, Flex, FlexItem, PageSection, Progress, ProgressSize } from '@patternfly/react-core';
import { useState } from 'react';
import TimesIcon from '@patternfly/react-icons/dist/esm/icons/times-icon';
import CommentsIcon from '@patternfly/react-icons/dist/esm/icons/comments-icon';
import { nameOf, useChat, type Conversation } from '../chat/ChatProvider';
import { useProcesses } from '../processes/ProcessProvider';
import { processTitle } from '../processes/processes';
import './ProcessDock.css';

/**
 * The process dock (design system spec 4.1): processes set aside, along the bottom of the page, each with its progress
 * by archetype. Choosing one brings it back in front; closing one ends it without committing anything. Shown only while
 * something is in it. The entries scroll sideways inside the dock, never the page.
 */
/**
 * A set-aside conversation's state in words (design system spec 4.1, Process dock): what it is waiting for, or how much
 * it holds.
 */
export function conversationWords(c: Conversation): string {
  if (c.turns.some((t) => t.status === 'waiting')) return 'Waiting for an answer';
  if (c.answeredWhileAside) return 'Answer ready';
  const asked = c.turns.length;
  return asked ? `${asked} ${asked === 1 ? 'question' : 'questions'}` : 'No questions yet';
}

/** Whether the dock is collapsed, kept on the device like the list's cards or table (design system spec 4.1). */
const COLLAPSED_KEY = 'tapestry.dockCollapsed';

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(COLLAPSED_KEY, 'true');
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
}

export function ProcessDock() {
  const { docked, restore, close } = useProcesses();
  const chat = useChat();
  // Collapsing keeps the dock out of the way; setting more aside does not reopen it (design system spec 4.1).
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const count = docked.length + chat.aside.length;
  if (!count) return null;
  const toggle = (_event: unknown, isExpanded: boolean) => {
    setCollapsed(!isExpanded);
    saveCollapsed(!isExpanded);
  };
  return (
    <PageSection
      stickyOnBreakpoint={{ default: 'bottom' }}
      padding={{ default: 'noPadding' }}
      aria-label="Processes set aside"
      className={`app-process-dock${collapsed ? ' app-process-dock--collapsed' : ''}`}
    >
      <ExpandableSection
        toggleWrapper="h2"
        toggleContent={`Set aside (${count})`}
        isExpanded={!collapsed}
        onToggle={toggle}
        className="app-process-dock__section"
      >
        <ul className="app-process-dock__list">
          {docked.map((p) => {
            const title = processTitle(p);
            return (
              <li key={p.id} className="app-process-dock__item">
                <Card isCompact className="app-process-dock__card">
                  <CardBody>
                    <Flex flexWrap={{ default: 'nowrap' }} alignItems={{ default: 'alignItemsFlexStart' }} gap={{ default: 'gapSm' }}>
                      <FlexItem grow={{ default: 'grow' }}>
                        <Button variant="link" isInline onClick={() => restore(p.id)}>
                          {title}
                        </Button>
                        <Progress
                          size={ProgressSize.sm}
                          value={p.progress.fraction === null ? undefined : Math.round(p.progress.fraction * 100)}
                          measureLocation="none"
                          aria-label={`${title}: ${p.progress.words}`}
                          variant={p.progress.status}
                          {...(p.progress.fraction === null ? { valueText: p.progress.words } : {})}
                        />
                        <Content component="small">{p.progress.words}</Content>
                      </FlexItem>
                      <Button variant="plain" icon={<TimesIcon />} aria-label={`Close ${title}`} onClick={() => close(p.id)} />
                    </Flex>
                  </CardBody>
                </Card>
              </li>
            );
          })}
          {/* Conversations set aside: the Ask icon where a process has its progress bar (design system spec 4.1). */}
          {chat.aside.map((c) => {
            const title = `Ask: ${nameOf(c)}`;
            const words = conversationWords(c);
            return (
              <li key={c.id} className="app-process-dock__item">
                <Card isCompact className="app-process-dock__card">
                  <CardBody>
                    <Flex flexWrap={{ default: 'nowrap' }} alignItems={{ default: 'alignItemsFlexStart' }} gap={{ default: 'gapSm' }}>
                      <FlexItem grow={{ default: 'grow' }}>
                        <Button variant="link" isInline onClick={() => chat.restore(c.id)}>
                          {title}
                        </Button>
                        <Flex gap={{ default: 'gapXs' }} alignItems={{ default: 'alignItemsCenter' }} flexWrap={{ default: 'nowrap' }}>
                          <CommentsIcon aria-hidden className="app-process-dock__ask" />
                          <Content component="small">{words}</Content>
                        </Flex>
                      </FlexItem>
                      <Button variant="plain" icon={<TimesIcon />} aria-label={`Close ${title}`} onClick={() => chat.dismiss(c.id)} />
                    </Flex>
                  </CardBody>
                </Card>
              </li>
            );
          })}
        </ul>
      </ExpandableSection>
    </PageSection>
  );
}
