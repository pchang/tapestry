import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ViewNode, ViewSpec } from './catalog';
import { ViewRenderer } from './Renderer';

// The controls that narrow a list (design system spec 4.3): the checkbox select, a label that can be taken away, and the Ask field.
const view = (root: ViewNode): ViewSpec => ({ pattern: 'card-view', because: 'test', root });

describe('Select', () => {
  const select: ViewNode = {
    component: 'Select',
    props: { label: 'Filter', 'aria-label': 'Filter these queries', icon: 'filter', count: 1 },
    children: [{ component: 'SelectGroup', props: { label: 'Status' }, children: ['open', 'closed', 'lost'].map((v, i): ViewNode => ({ component: 'SelectOption', props: { label: v, value: v, count: 2 - i }, field: 'f' })) }],
  };
  it('adds and takes away values in its field, stays open while choosing, and does not offer a value nothing has', async () => {
    const onField = vi.fn();
    render(<ViewRenderer view={view(select)} host={{ values: { f: 'open' }, onField }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Filter these queries, 1 chosen' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /closed/ }));
    expect(onField).toHaveBeenLastCalledWith('f', 'open closed');
    await userEvent.click(screen.getByRole('checkbox', { name: /open/ }));
    expect(onField).toHaveBeenLastCalledWith('f', '');
    expect(screen.getByRole('checkbox', { name: /lost/ })).toBeDisabled();
  });
});

it('a Label bound to a field takes its value away', async () => {
  const onField = vi.fn();
  render(<ViewRenderer view={view({ component: 'Label', props: { label: 'Status: open', value: 'open' }, field: 'f' })} host={{ values: { f: 'open closed' }, onField }} />);
  await userEvent.click(screen.getByRole('button', { name: 'Remove Status: open' }));
  expect(onField).toHaveBeenCalledWith('f', 'closed');
});

describe('the Ask field', () => {
  function Host({ onIntent, isBusy = false, opensWith }: { onIntent: (i: string) => void; isBusy?: boolean; opensWith?: string }) {
    const [q, setQ] = useState('');
    const node: ViewNode = { component: 'TextArea', props: { 'aria-label': 'Ask about these queries', opensFrom: 'ask', isBusy, ...(opensWith ? { opensWith } : {}) }, field: 'q', intent: 'ask-list' };
    return <ViewRenderer view={view(node)} host={{ values: { q }, onField: (_f, v) => setQ(v), onIntent }} />;
  }
  const icon = () => screen.getByRole('button', { name: 'Ask about these queries' });
  const field = () => screen.getByRole('textbox', { name: 'Ask about these queries' });

  it('opens from its icon, sends with Enter, and Escape closes it back onto the icon', async () => {
    const onIntent = vi.fn();
    render(<Host onIntent={onIntent} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(icon());
    expect(field()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onIntent).not.toHaveBeenCalled();
    await userEvent.keyboard('late{Shift>}{Enter}{/Shift}ones{Enter}');
    expect(field()).toHaveValue('late\nones');
    expect(onIntent).toHaveBeenCalledExactlyOnceWith('ask-list');
    await userEvent.keyboard('{Escape}');
    expect(icon()).toHaveFocus();
    await userEvent.click(icon());
    expect(field()).toHaveValue('');
  });

  it('shows it is working in place of Send, and opens with a question to put another way', async () => {
    const { rerender } = render(<Host onIntent={vi.fn()} opensWith="late ones" />);
    await userEvent.click(icon());
    expect(field()).toHaveValue('late ones');
    rerender(<Host onIntent={vi.fn()} isBusy opensWith="late ones" />);
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('folds away when it is left empty', async () => {
    render(<Host onIntent={vi.fn()} />);
    await userEvent.click(icon());
    await userEvent.click(document.body);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
