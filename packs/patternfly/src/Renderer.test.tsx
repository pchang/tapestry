import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { catalog, componentsById, type ViewNode, type ViewSpec } from './catalog';
import { icons } from './icons';
import { library } from './library';
import { ViewRenderer } from './Renderer';
import { validateView } from './validateView';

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

  it('draws a web address as a link to it that opens in a new tab, and says so to assistive technology (design system spec 4.4, Overview)', () => {
    const address = 'https://github.com/acme/published/commit/c0ffee1';
    const visit: ViewNode = { component: 'Button', props: { label: address, variant: 'link', isInline: true, icon: 'external-link-alt', iconPosition: 'end' }, visits: address };
    render(<ViewRenderer view={view(visit)} host={{}} />);
    const link = screen.getByRole('link', { name: /^https:\/\/github\.com\/acme\/published\/commit\/c0ffee1 ?\(opens in a new tab\)$/ });
    expect(link).toHaveAttribute('href', address);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveClass('app-web-address');
  });

  it('ends a text with its cue, and keeps the room of its lines (design system spec 4.4, The briefing)', () => {
    const cue: ViewNode = { component: 'Tooltip', props: { content: 'Worded by m-1' }, children: [{ component: 'Label', props: { label: 'Worded by AI', isCompact: true } }] };
    const root: ViewNode = { component: 'Content', props: { label: 'All is well.', holdsLines: 2 }, children: [cue] };
    expect(validateView(view(root)).errors).toEqual([]);
    render(<ViewRenderer view={view(root)} host={{}} />);
    const text = screen.getByText(/^All is well/);
    expect(text).toHaveTextContent(/^All is well\. Worded by AI$/);
    expect(text).not.toHaveAttribute('holdslines');
    expect(consoleError).not.toHaveBeenCalled();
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

  it('gives an Alert a close button only when it can be dismissed, and dismisses nothing else', async () => {
    const intents: string[] = [];
    const alert = { component: 'Alert', props: { variant: 'success', title: 'Triage done on SC-004' } };
    const { unmount } = render(<ViewRenderer view={view(alert)} />);
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    render(<ViewRenderer view={view({ ...alert, intent: 'dismiss' })} host={{ onIntent: (i) => intents.push(i) }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close: Triage done on SC-004' }));
    expect(intents).toEqual(['dismiss']);
    expect(validateView(view({ component: 'Button', props: { label: 'Close' }, intent: 'dismiss' })).valid).toBe(false);
    expect(validateView(view({ ...alert, intent: 'submit' })).valid).toBe(false);
  });

  it('gives a full-screen Modal its size back on Escape, and never closes it', async () => {
    const onIntent = vi.fn();
    const tip = (label: string, icon: string, intent: 'expand' | 'minimize'): ViewNode => ({ component: 'Tooltip', props: { content: label }, children: [{ component: 'Button', props: { variant: 'plain', icon, 'aria-label': label }, intent }] });
    render(
      <ViewRenderer
        view={view({
          component: 'Modal',
          props: { 'aria-label': 'New Check', isFullScreen: true },
          children: [{ component: 'ModalHeader', props: { title: 'New Check' }, children: [tip('Restore', 'compress', 'expand'), tip('Minimize', 'minus', 'minimize')] }],
        })}
        host={{ onIntent }}
      />,
    );
    expect(screen.getByRole('dialog')).toHaveClass('app-modal--full-screen');
    await userEvent.keyboard('{Escape}');
    expect(onIntent.mock.calls).toEqual([['expand']]);
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await userEvent.click(screen.getByRole('button', { name: 'Minimize' }));
    expect(onIntent.mock.calls.map(([i]) => i)).toEqual(['expand', 'expand', 'minimize']);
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

  it('fills a field from a card chosen anywhere, its title the button, and marks a part of a chart with its color (design system spec 4.4, The briefing)', async () => {
    const onField = vi.fn();
    const tile: ViewNode = {
      component: 'Card',
      fills: { field: 'objectTab', value: 'figure:a' },
      children: [{ component: 'CardTitle', props: { label: 'Open work', component: 'h3' } }, { component: 'CardBody', children: [{ component: 'Content', props: { label: '3' } }] }],
    };
    expect(validateView(view(tile)).errors.join()).toBe('');
    const { container, rerender } = render(<ViewRenderer view={view(tile)} host={{ onField }} />);
    await userEvent.click(screen.getByText('3'));
    await userEvent.click(screen.getByRole('button', { name: 'Open work' }));
    // Once each: the button's own click is not also the card's.
    expect(onField.mock.calls).toEqual([['objectTab', 'figure:a'], ['objectTab', 'figure:a']]);

    const color = 'var(--pf-t--chart--color--green--300)';
    const part: ViewNode = { component: 'Button', props: { label: 'open 3', variant: 'link', isInline: true, chartColor: color }, fills: { field: 'objectTab', value: 'figure:a/open' } };
    rerender(<ViewRenderer view={view(part)} host={{ onField }} />);
    expect(screen.getByRole('button', { name: 'open 3' })).toHaveAttribute('data-fills', 'figure:a/open');
    expect(container.querySelector('.app-swatch')).toHaveAttribute('aria-hidden', 'true');
    // In a sample nothing opens, so the part is words, with its swatch still (design system spec 4.4, Changing an overview).
    rerender(<ViewRenderer view={view({ component: 'Content', props: { label: 'open 3', chartColor: color } })} host={{ onField }} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('.app-swatch')).toHaveAttribute('aria-hidden', 'true');
    const beside = (staysInView: boolean): ViewNode => ({ component: 'Grid', children: [{ component: 'GridItem', props: { span: 12, staysInView }, children: [{ component: 'Content', props: { label: 'A sample' } }] }] });
    for (const stays of [true, false]) {
      rerender(<ViewRenderer view={view(beside(stays))} host={{ onField }} />);
      expect(container.querySelectorAll('.app-stays-in-view')).toHaveLength(stays ? 1 : 0);
    }
    // A fitted grid is measured by a box of its own, and knows how many items may share a row.
    rerender(<ViewRenderer view={view({ component: 'Grid', props: { isFitted: true }, children: [1, 2, 3].map(() => ({ component: 'GridItem', children: [] })) })} host={{ onField }} />);
    expect(container.querySelector<HTMLElement>('.app-fitted > .pf-v6-l-grid')!.style.getPropertyValue('--app-fitted--Items')).toBe('3');
    // Only a Card or a Button fills a field.
    expect(validateView(view({ component: 'Content', props: { label: 'x' }, fills: { field: 'a', value: 'b' } })).errors.join()).toMatch(/only a Card or a Button fills a field/);
  });

  describe('a look being chosen (design system spec 5.1, A variation\'s form)', () => {
    const colorField = (refused?: { reason: string; nearest: string }): ViewNode => ({
      component: 'FormGroup',
      props: { label: 'Brand color', isRequired: true },
      children: [
        { component: 'TextInput', props: { 'aria-label': 'Brand color', isRequired: true, swatch: true, ...(refused ? { validated: 'error' } : {}) }, field: 'brandColor' },
        ...(refused
          ? [
              { component: 'HelperText', children: [{ component: 'HelperTextItem', props: { label: refused.reason, variant: 'error' } }] } as ViewNode,
              { component: 'Button', props: { label: `Use ${refused.nearest}`, variant: 'link', isInline: true }, fills: { field: 'brandColor', value: refused.nearest } } as ViewNode,
            ]
          : []),
      ],
    });

    it('shows a swatch of the color the field holds, and none until it holds one', () => {
      const { container, rerender } = render(<ViewRenderer view={view(colorField())} host={{ values: { brandColor: '#0f' } }} />);
      expect(container.querySelector('circle')).toBeNull();
      rerender(<ViewRenderer view={view(colorField())} host={{ values: { brandColor: '#2ec4b6' } }} />);
      expect(container.querySelector('circle')).toHaveAttribute('fill', '#2ec4b6');
    });

    it('describes a refused color by the helper text that says why, and Use fills the nearest that passes', async () => {
      const onField = vi.fn();
      const reason = '#2ec4b6 is too light: brand color on white is 2.0:1, under 4.5:1';
      render(<ViewRenderer view={view(colorField({ reason, nearest: '#1d8277' }))} host={{ values: { brandColor: '#2ec4b6' }, onField }} />);
      const input = screen.getByRole('textbox', { name: 'Brand color' });
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveAccessibleDescription(expect.stringContaining(reason));
      await userEvent.click(screen.getByRole('button', { name: 'Use #1d8277' }));
      expect(onField).toHaveBeenCalledWith('brandColor', '#1d8277');
    });

    it('takes only an SVG for a logo, keeping its text, and refuses any other file, naming it', async () => {
      const onField = vi.fn();
      const logo: ViewNode = { component: 'FormGroup', props: { label: 'Logo' }, children: [{ component: 'FileUpload', props: { 'aria-label': 'Logo', accept: 'svg' }, field: 'logo' }] };
      const { container } = render(<ViewRenderer view={view(logo)} host={{ values: {}, onField }} />);
      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
      await userEvent.upload(input, new File([svg], 'mark.svg', { type: 'image/svg+xml' }));
      await vi.waitFor(() => expect(onField).toHaveBeenCalledWith('logo', svg));
      onField.mockClear();
      await userEvent.upload(input, new File(['x'], 'mark.png', { type: 'image/png' }), { applyAccept: false });
      expect(await screen.findByText('Only an SVG can be uploaded: mark.png is not one')).toBeInTheDocument();
      expect(onField).not.toHaveBeenCalledWith('logo', 'x');
    });

    it('draws a node framed in the look the host gives, in its own document, in light or dark mode, and inert', async () => {
      const sample: ViewNode = { component: 'Flex', framesLook: 'dark', children: [{ component: 'Button', props: { label: 'Save', variant: 'primary' } }] };
      const sheet = 'html:root[data-look] { --pf-t--global--color--brand--default: #1d8277; }';
      const { container, rerender } = render(<ViewRenderer view={view(sample)} host={{ lookStylesheet: sheet }} />);
      const frame = container.querySelector('iframe')!;
      expect(frame).toHaveAccessibleName('A sample in this look, in dark mode');
      const doc = frame.contentDocument!;
      await vi.waitFor(() => expect(doc.querySelector('button')).not.toBeNull());
      expect(doc.documentElement).toHaveAttribute('data-look');
      expect(doc.documentElement).toHaveClass('pf-v6-theme-dark');
      expect(doc.querySelector('button')!.textContent).toBe('Save');
      expect((doc.querySelector('.app-look-frame-page') as HTMLElement & { inert: boolean }).inert).toBe(true);
      expect([...doc.querySelectorAll('style')].some((s) => s.textContent === sheet)).toBe(true);
      // The look changes as it is chosen; the frame keeps its document.
      rerender(<ViewRenderer view={view(sample)} host={{ lookStylesheet: sheet.replace('1d8277', '0f766e') }} />);
      await vi.waitFor(() => expect([...doc.querySelectorAll('style')].some((s) => s.textContent?.includes('0f766e'))).toBe(true));
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    });
  });
});
