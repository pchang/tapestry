import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { catalog, componentsById, type ViewNode, type ViewSpec } from './catalog';
import { icons } from './icons';
import { library } from './library';
import { ViewRenderer } from './Renderer';

const view = (root: ViewNode): ViewSpec => ({ pattern: 'card-view', because: 'test', root });

let consoleError: MockInstance;
beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

describe('ViewRenderer', () => {
  it('draws Ask in the brand color, so the way into the AI stands apart from plain icon buttons, and starts the conversation', async () => {
    const onAsk = vi.fn();
    const ask: ViewNode = { component: 'Button', props: { variant: 'plain', icon: 'comments', 'aria-label': 'Ask about SC-001' }, asks: 'urn:sc-001' };
    render(<ViewRenderer view={view(ask)} host={{ onAsk }} />);
    const button = screen.getByRole('button', { name: 'Ask about SC-001' });
    expect(button).toHaveClass('app-ask');
    await userEvent.click(button);
    expect(onAsk).toHaveBeenCalledWith('urn:sc-001');
  });

  it('has an icon for every name the catalog allows, and no others', () => {
    const allowed = (componentsById.get('Icon')!.props as { properties: { name: { enum: string[] } } }).properties.name.enum;
    expect(Object.keys(icons).sort()).toEqual([...allowed].sort());
  });

  it('bundles exactly the PatternFly components the catalog allows', () => {
    const exports = [...new Set(catalog.components.map((c) => c.import.export))].sort();
    expect(Object.keys(library).sort()).toEqual(exports);
  });

  describe.each(catalog.components.map((c) => [c.id, c] as const))('%s', (_id, entry) => {
    it('renders every example without errors or warnings', () => {
      const overlay = (n: ViewNode): boolean => Boolean(componentsById.get(n.component)?.overlay) || (n.children ?? []).some(overlay);
      for (const example of entry.examples) {
        const { container, unmount } = render(<ViewRenderer view={view(example)} />);
        // Overlays draw into the page body, outside the container.
        if (overlay(example)) expect(screen.getByRole('dialog')).toBeInTheDocument();
        else expect(container).not.toBeEmptyDOMElement();
        unmount();
      }
      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  it('draws nothing for an invalid view and reports why', () => {
    const onInvalid = vi.fn();
    const { container } = render(<ViewRenderer view={view({ component: 'Spreadsheet' })} host={{ onInvalid }} />);
    expect(container).toBeEmptyDOMElement();
    expect(onInvalid).toHaveBeenCalledWith(['view.root unknown component "Spreadsheet"']);
  });

  it('runs an action through the host handler', async () => {
    const onAction = vi.fn();
    const node: ViewNode = { component: 'Button', props: { label: 'Assess' }, action: { method: 'Assess', target: 'case:SC-0007' } };
    render(<ViewRenderer view={view(node)} host={{ onAction }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Assess' }));
    expect(onAction).toHaveBeenCalledWith(node.action, node);
  });

  it('connects form labels to their controls', () => {
    render(
      <ViewRenderer
        view={view({
          component: 'Stack',
          children: [
            { component: 'StackItem', children: [{ component: 'Checkbox', props: { label: 'Include resolved' } }] },
            { component: 'StackItem', children: [{ component: 'Switch', props: { label: 'Show unblinded' } }] },
          ],
        })}
      />,
    );
    expect(screen.getByLabelText('Include resolved')).toHaveAttribute('type', 'checkbox');
    expect(screen.getByLabelText('Show unblinded')).toHaveAttribute('type', 'checkbox');
  });

  it('exposes named icons as images', () => {
    render(<ViewRenderer view={view({ component: 'Icon', props: { name: 'bell', 'aria-label': 'Alerts' } })} />);
    expect(screen.getByRole('img', { name: 'Alerts' })).toBeInTheDocument();
  });

  it('binds fields to the host’s values and reports changes', async () => {
    const values: Record<string, string> = { reason: 'Deviation', seriousness: 'urn:serious' };
    const changes: [string, string][] = [];
    const intents: string[] = [];
    render(
      <ViewRenderer
        view={view({
          component: 'Form',
          children: [
            { component: 'FormGroup', props: { label: 'Reason' }, children: [{ component: 'TextArea', props: { 'aria-label': 'Reason' }, field: 'reason' }] },
            {
              component: 'FormGroup',
              props: { label: 'Seriousness', role: 'radiogroup' },
              children: [
                { component: 'Radio', props: { label: 'non-serious', name: 's', value: 'urn:non' }, field: 'seriousness' },
                { component: 'Radio', props: { label: 'serious', name: 's', value: 'urn:serious' }, field: 'seriousness' },
              ],
            },
          ],
        })}
        host={{ values, onField: (f, v) => changes.push([f, v]), onIntent: (i) => intents.push(i) }}
      />,
    );
    expect(screen.getByLabelText('Reason')).toHaveValue('Deviation');
    expect(screen.getByLabelText('serious')).toBeChecked();
    await userEvent.click(screen.getByLabelText('non-serious'));
    await userEvent.type(screen.getByLabelText('Reason'), '!');
    expect(changes).toEqual([['seriousness', 'urn:non'], ['reason', 'Deviation!']]);
  });

  it('gives buttons their intent, and cancels a Modal on Escape', async () => {
    const intents: string[] = [];
    render(
      <ViewRenderer
        view={view({
          component: 'Modal',
          props: { 'aria-label': 'Close case SC-001', variant: 'small' },
          children: [
            { component: 'ModalHeader', props: { title: 'Close case SC-001' } },
            { component: 'ModalFooter', children: [{ component: 'Button', props: { label: 'Close case' }, intent: 'submit' }] },
          ],
        })}
        host={{ onIntent: (i) => intents.push(i) }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close case' }));
    await userEvent.keyboard('{Escape}');
    expect(intents).toEqual(['submit', 'cancel']);
  });

  it('hides decorative icons from screen readers', () => {
    const { container } = render(<ViewRenderer view={view({ component: 'Icon', props: { name: 'bell' } })} />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
