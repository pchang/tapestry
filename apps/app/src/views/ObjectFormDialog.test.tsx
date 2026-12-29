import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GatewayClient, ObjectForm, WholeStart } from '../data/client';
import { NS } from '@pablo/core/ontology/ontology';
import { ProcessDock } from '../chrome/ProcessDock';
import { ChatProvider } from '../chat/ChatProvider';
import { NotificationsProvider } from '../notifications/NotificationsProvider';
import { ObjectPanelProvider } from '../objects/ObjectPanelProvider';
import { PrincipalProvider } from '../principal/PrincipalProvider';
import { ProcessHost } from '../processes/ProcessHost';
import { ProcessProvider, useProcesses } from '../processes/ProcessProvider';
import { newForm, type FormTarget } from '../processes/processes';

// Creating and editing as a process (platform spec 5.4, Several at once; design system spec 5.1, Setting a process aside),
// with a stand-in gateway, so a document can take its time to be read.

let current: GatewayClient;
vi.mock('../data/client', async (original) => ({ ...(await original<typeof import('../data/client')>()), gatewayClient: async () => current }));
beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

const field = (name: string, label: string, value?: string) => ({ name, label, kind: 'line', property: `urn:${name}`, required: name === 'name', ...(value ? { value } : {}) });

function Open({ target }: { target: FormTarget }) {
  const { open } = useProcesses();
  return <button onClick={() => open({ object: 'urn:Check', objectIdentifier: '', method: target.mode, label: 'New', archetype: 'Fill in', form: newForm(target) })}>Open</button>;
}

function page(target: FormTarget, client: Partial<Record<keyof GatewayClient, unknown>>) {
  current = {
    me: async () => ({ mode: 'preview' as const }),
    world: async () => ({ namespace: 'urn:test:', stateNamespace: 'urn:test:' }),
    people: async () => [{ person: 'urn:ben', name: 'Ben Okafor', roles: [{ role: 'urn:cdm', label: 'Clinical Data Manager' }] }],
    notifications: async () => [],
    previewCreate: async () => ({ changes: [], created: [], pending: [], pendingDescriptions: [], background: [] }),
    previewEdit: async () => ({ changes: [], created: [], pending: [], pendingDescriptions: [], background: [] }),
    ...client,
  } as unknown as GatewayClient;
  render(
    <PrincipalProvider fallback={null}>
      <NotificationsProvider>
        <ProcessProvider>
          <ObjectPanelProvider>
            <ChatProvider>
              <Open target={target} />
              <ProcessHost />
              <ProcessDock />
            </ChatProvider>
          </ObjectPanelProvider>
        </ProcessProvider>
      </NotificationsProvider>
    </PrincipalProvider>,
  );
}

const dock = () => screen.getByRole('region', { name: 'Processes set aside' });
const dialog = () => screen.findByRole('dialog', undefined, { timeout: 5000 });

describe('a form set aside', () => {
  it('goes on reading a document in the dock, then opens on what was read', async () => {
    const form = {
      mode: 'create', type: 'urn:Check', typeLabel: 'Check', titledBy: 'name', fields: [field('name', 'Name')],
      startingPoints: [{ startingPoint: 'urn:upload', label: 'Upload a check', description: 'Read one.', skill: 'urn:s', skillLabel: 'Start a check', begins: `${NS.p}BeginFromDocument`, available: true }],
    } as unknown as ObjectForm;
    let read!: (w: WholeStart) => void;
    const startWhole = vi.fn(() => new Promise<WholeStart>((resolve) => (read = resolve)));
    page({ mode: 'create', type: 'urn:Check' }, { createForm: async () => form, startWhole });
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }, { timeout: 5000 }));
    const start = await dialog();
    await userEvent.upload(start.querySelector<HTMLInputElement>('input[type=file]')!, new File(['%PDF-1.7'], 'weekly.pdf', { type: 'application/pdf' }));
    await waitFor(() => expect(within(start).getByRole('button', { name: 'Continue' })).toBeEnabled());
    await userEvent.click(within(start).getByRole('button', { name: 'Continue' }));
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Minimize' }));
    expect(await within(dock()).findByText('Reading your document')).toBeInTheDocument();

    // Brought back meanwhile, it is still reading, and asks for nothing again.
    await userEvent.click(within(dock()).getByRole('button', { name: 'New Check' }));
    expect(within(await dialog()).getByText('Reading your document. It can take a few minutes.')).toBeInTheDocument();
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Minimize' }));

    await act(async () => read({ from: { reading: 'urn:reading-1' }, label: 'weekly.pdf', values: { name: 'Weekly review' }, parts: [], unseen: 0, model: 'reader', leftOut: [] } as unknown as WholeStart));
    expect(await within(dock()).findByText('Read, ready to review')).toBeInTheDocument();
    await userEvent.click(within(dock()).getByRole('button', { name: /^New Check/ }));
    expect(await within(await dialog()).findByRole('textbox', { name: /^Name/ })).toHaveValue('Weekly review');
    expect(startWhole).toHaveBeenCalledTimes(1);
  });

  it('takes in what others changed on the object, except where the person changed it', async () => {
    let now = [field('name', 'Name', 'First'), field('note', 'Note', 'Old note')];
    page({ mode: 'edit', object: 'urn:C-1' }, { editForm: async () => ({ mode: 'edit', type: 'urn:Check', typeLabel: 'Check', object: { iri: 'urn:C-1', identifier: 'C-1', title: 'First' }, fields: now }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }, { timeout: 5000 }));
    const name = await within(await dialog()).findByRole('textbox', { name: /^Name/ });
    await userEvent.clear(name);
    await userEvent.type(name, 'Mine');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Minimize' }));
    now = [field('name', 'Name', 'Theirs'), field('note', 'Note', 'New note')];
    await userEvent.click(await within(dock()).findByRole('button', { name: 'Edit C-1' }));
    expect(await within(await dialog()).findByRole('textbox', { name: /^Name/ })).toHaveValue('Mine');
    expect(within(await dialog()).getByRole('textbox', { name: /^Note/ })).toHaveValue('New note');
  });
});
