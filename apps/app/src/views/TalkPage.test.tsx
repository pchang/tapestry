import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { RefusedError, type CommitResult, type ConversationView, type GatewayClient, type MethodComposition } from '../data/client';
import { PrincipalProvider } from '../principal/PrincipalProvider';
import type { ProcessRecord } from '../processes/processes';
import { ComposeDialog } from './ComposeDialog';
import { processProgress } from './composeView';

// Talk it through (design system spec 5.1), driven through the real dialog and renderer. The client is a stand-in for
// the gateway, so the page can be tested without a model; the gateway's own conversations are tested in talk.test.ts.

const object = { iri: 'urn:CLM-1', identifier: 'CLM-1', type: 'urn:Claim', typeLabel: 'Claim', title: 'Water in the kitchen', pluralLabel: 'Claims', state: {} };
const composition: MethodComposition = { method: 'urn:AssessClaim', label: 'Assess claim', archetype: { archetype: 'urn:TalkItThrough', label: 'Talk it through' }, steps: [], object, inputs: [] };
const at = '2026-12-16T10:00:00Z';
const base: ConversationView = {
  conversation: 'urn:conversation/1',
  skill: 'urn:AssessmentInterview',
  skillLabel: 'Assessment interview',
  method: composition.method,
  methodLabel: 'Assess claim',
  object: object.iri,
  objectIdentifier: 'CLM-1',
  status: 'open',
  turns: [{ speaker: 'skill', text: 'What did you find when you inspected the property?', why: 'The finding is what the assessment records.', at }],
  questionsAnswered: 0,
};
const answered: ConversationView = {
  ...base,
  turns: [...base.turns, { speaker: 'person', text: 'A burst pipe under the sink.', at }, { speaker: 'skill', text: 'I have enough to propose. Review it below.', at }],
  questionsAnswered: 1,
  proposal: {
    proposal: 'urn:proposal/1',
    skill: base.skill,
    label: base.skillLabel,
    version: '1.0',
    method: composition.method,
    ranBy: { model: 'claude-opus-5-5' },
    reasoning: 'You found a burst pipe, which the policy covers.',
    values: [{ name: 'finding', label: 'Finding', value: 'Burst pipe under the sink; covered.', valueLabel: 'Burst pipe under the sink; covered.', restsOn: [], quotes: ['A burst pipe under the sink.'] }],
    restsOn: [],
    generatedAt: at,
  },
};
const drafted: ConversationView = {
  ...base,
  turns: [{ speaker: 'skill', text: 'I have drafted it from what you wrote. Review it below, the assumptions first.', at }],
  given: { kind: 'text', characters: 40 },
  proposal: {
    ...answered.proposal!,
    proposal: 'urn:proposal/2',
    values: [{ name: 'finding', label: 'Finding', value: 'Burst pipe; covered.', valueLabel: 'Burst pipe; covered.', restsOn: [], quotes: [] }],
    draftedFrom: 'exports/abc-written.txt',
    assumptions: [
      { part: 'example:CLM-1', label: 'Example CLM-1', assumed: 'Nothing you gave says this.', accepted: false },
      { part: 'role:Adjuster', label: 'Adjuster', assumed: 'An adjuster assesses every claim.', accepted: false },
    ],
  },
};
const settledAll: ConversationView = { ...drafted, proposal: { ...drafted.proposal!, assumptions: drafted.proposal!.assumptions!.map((a) => ({ ...a, accepted: true })) } };
const committed: CommitResult = { commit: 'urn:c1', changes: [], created: [], pending: [], pendingDescriptions: [], background: [] };

function fakeClient(overrides: Partial<GatewayClient> = {}) {
  const client = {
    me: async () => ({ mode: 'preview' as const }),
    world: async () => ({ namespace: 'urn:test:', stateNamespace: 'urn:test:' }),
    people: async () => [{ person: 'urn:tomas', name: 'Tomás Reyes', roles: [{ role: 'urn:adjuster', label: 'Adjuster' }] }],
    compose: vi.fn(async () => composition),
    chooseSteps: vi.fn(async () => ({ steps: [], chosenBy: 'rules' as const, taken: [] })),
    talkStart: vi.fn(async () => ({ documents: false })),
    talk: vi.fn(async () => base),
    draftFrom: vi.fn(async () => drafted),
    settleAssumption: vi.fn(async () => drafted),
    answer: vi.fn(async () => answered),
    conversation: vi.fn(async () => base),
    discardConversation: vi.fn(async () => ({ ...base, status: 'discarded' as const })),
    commit: vi.fn(async () => committed),
    propose: vi.fn(async () => ({ proposals: [], notRun: [] })),
    preview: vi.fn(async () => {
      throw new RefusedError(['not used']);
    }),
    ...overrides,
  };
  return client as unknown as GatewayClient & typeof client;
}

let current: GatewayClient;
vi.mock('../data/client', async (original) => ({ ...(await original<typeof import('../data/client')>()), gatewayClient: async () => current }));

function open(client: GatewayClient, process?: ProcessRecord) {
  current = client;
  const onDone = vi.fn<(c: MethodComposition, r: CommitResult) => void>();
  const onCancel = vi.fn<(notice?: ViewNode) => void>();
  const onChange = vi.fn();
  const view = render(
    <StrictMode>
      <PrincipalProvider fallback={null}>
        <ComposeDialog object={object.iri} method={composition.method} onDone={onDone} onCancel={onCancel} onChange={onChange} onMinimize={() => undefined} process={process} />
      </PrincipalProvider>
    </StrictMode>,
  );
  return { ...view, onDone, onCancel, onChange };
}

/** Three ways in: Help me describe it, then Start. */
async function help() {
  await userEvent.click(await screen.findByRole('radio', { name: 'Help me describe it' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start' }));
}

describe('Talk it through', () => {
  it('opens on three ways in, asking nothing of the model, then on the skill’s first question once help is chosen, starting it once even when React mounts it twice', async () => {
    const client = fakeClient();
    open(client);
    expect(await screen.findByRole('heading', { level: 1, name: 'Assess claim · CLM-1' })).toBeInTheDocument();
    // A large modal over the page, named by its title, with a close button (design system spec 5.1).
    const dialog = screen.getByRole('dialog', { name: 'Assess claim · CLM-1' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'How do you want to start?' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Write it out' })).toBeInTheDocument();
    // The connected model reads no documents here, so there is no upload.
    expect(screen.queryByRole('radio', { name: 'Upload a document' })).not.toBeInTheDocument();
    expect(client.talk).not.toHaveBeenCalled();
    await help();
    expect(await screen.findByText('What did you find when you inspected the property?')).toBeInTheDocument();
    expect(screen.getByText('The finding is what the assessment records.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "I don't know" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Give me an example' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Answer in your own words')).toBeInTheDocument();
    expect(client.talk).toHaveBeenCalledTimes(1);
    expect(client.propose).not.toHaveBeenCalled();
    expect(client.preview).not.toHaveBeenCalled();
  });

  it('sends an answer, then continues as a review of the proposal, each part with the words it came from', async () => {
    const client = fakeClient();
    const { onDone } = open(client);
    await help();
    await userEvent.type(await screen.findByPlaceholderText('Answer in your own words'), 'A burst pipe under the sink.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(client.answer).toHaveBeenCalledWith(expect.anything(), base.conversation, 'A burst pipe under the sink.');
    expect(await screen.findByText('Review the proposal')).toBeInTheDocument();
    expect(screen.getByText('Suggested by AI')).toBeInTheDocument();
    expect(screen.getByText('Burst pipe under the sink; covered.')).toBeInTheDocument();
    expect(screen.getByText('“A burst pipe under the sink.”')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Answer in your own words')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(composition, committed));
    expect(client.commit).toHaveBeenCalledWith(expect.anything(), object.iri, composition.method, { finding: 'Burst pipe under the sink; covered.' }, undefined, undefined, 'urn:proposal/1');
  });

  it('a quick response is sent as the person’s answer', async () => {
    const client = fakeClient();
    open(client);
    await help();
    await userEvent.click(await screen.findByRole('button', { name: 'Give me an example' }));
    expect(client.answer).toHaveBeenCalledWith(expect.anything(), base.conversation, 'Give me an example');
  });

  it('discards only after a confirmation, and says so', async () => {
    const client = fakeClient();
    const { onCancel } = open(client);
    await help();
    await screen.findByText('What did you find when you inspected the property?');
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(client.discardConversation).not.toHaveBeenCalled();
    expect(screen.getByText(/Discard this conversation\?/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onCancel).toHaveBeenCalled());
    expect(client.discardConversation).toHaveBeenCalledWith(expect.anything(), base.conversation);
  });

  it('shows the gateway’s reasons when no model is connected, and no conversation', async () => {
    const client = fakeClient({ talkStart: vi.fn(async () => Promise.reject(new RefusedError(['No model is connected to talk this through. A deployment connects one.']))) });
    open(client);
    expect(await screen.findByText('No model is connected to talk this through. A deployment connects one.')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Answer in your own words')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'How do you want to start?' })).not.toBeInTheDocument();
  });

  it('keeps what the person said and shows the reasons when the model fails', async () => {
    const kept: ConversationView = { ...base, turns: [...base.turns, { speaker: 'person', text: 'A burst pipe.', at }], questionsAnswered: 1 };
    const client = fakeClient({
      answer: vi.fn(async () => Promise.reject(new RefusedError(['The model could not carry on the conversation. What you said is kept; try again.']))),
      conversation: vi.fn(async () => kept),
    });
    open(client);
    await help();
    await userEvent.type(await screen.findByPlaceholderText('Answer in your own words'), 'A burst pipe.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('The model could not carry on the conversation. What you said is kept; try again.')).toBeInTheDocument();
    expect(await screen.findByText('A burst pipe.')).toBeInTheDocument();
  });

  it('a restored process reads its conversation back and carries it on, and is minimized as questions answered', async () => {
    const client = fakeClient();
    const process: ProcessRecord = { id: 'p1', object: object.iri, objectIdentifier: 'CLM-1', method: composition.method, label: 'Assess claim', archetype: 'Talk it through', values: {}, conversation: base.conversation, progress: { fraction: null, words: '0 questions answered' } };
    const { onChange } = open(client, process);
    await screen.findByText('What did you find when you inspected the property?');
    expect(client.conversation).toHaveBeenCalledWith(expect.anything(), base.conversation);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ conversation: base.conversation, progress: { fraction: null, words: '0 questions answered' } }));
    expect(processProgress(composition, { status: 'incomplete' }, {}, { talk: { status: 'open', conversation: { ...base, questionsAnswered: 3 } } }).words).toBe('3 questions answered');
    expect(processProgress(composition, { status: 'incomplete' }, {}, { talk: { status: 'open', conversation: answered } }).words).toBe('Proposal ready');
    expect(processProgress(composition, { status: 'incomplete' }, {}, { talk: { status: 'open', conversation: drafted } }).words).toBe('2 assumptions to settle');
    expect(processProgress(composition, { status: 'incomplete' }, {}, { talk: { status: 'choosing', documents: false } }).words).toBe('Choosing how to start');
  });

  it('a conversation already under way opens where it was, not on the start', async () => {
    const client = fakeClient({ talkStart: vi.fn(async () => ({ documents: true, conversation: base })) });
    open(client);
    expect(await screen.findByText('What did you find when you inspected the property?')).toBeInTheDocument();
    expect(client.talk).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: 'How do you want to start?' })).not.toBeInTheDocument();
  });

  it('drafts from what is written, the assumptions first, and Accept waits until each is settled', async () => {
    const client = fakeClient({ settleAssumption: vi.fn(async () => settledAll) });
    const { onDone } = open(client);
    await userEvent.click(await screen.findByRole('radio', { name: 'Write it out' }));
    expect(screen.getByRole('button', { name: 'Draft it' })).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'What you have' }), 'A burst pipe under the sink.');
    await userEvent.click(screen.getByRole('button', { name: 'Draft it' }));
    expect(client.draftFrom).toHaveBeenCalledWith(expect.anything(), object.iri, composition.method, { text: 'A burst pipe under the sink.' });

    expect(await screen.findByRole('heading', { name: 'Not in your document' })).toBeInTheDocument();
    expect(screen.getAllByText('Assumed')).toHaveLength(2);
    expect(screen.getByText('An adjuster assesses every claim.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(screen.getByText('Accept or change each assumption first')).toBeInTheDocument();
    // The proposal is in review, so there is nothing to answer.
    expect(screen.queryByPlaceholderText('Answer in your own words')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Accept Example CLM-1' }));
    expect(client.settleAssumption).toHaveBeenCalledWith(expect.anything(), base.conversation, 'example:CLM-1', { accept: true });
    expect(await screen.findAllByText('Accepted')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(client.commit).toHaveBeenCalledWith(expect.anything(), object.iri, composition.method, { finding: 'Burst pipe; covered.' }, undefined, undefined, 'urn:proposal/2');
  });

  it('changes an assumption in a sentence, and asks for help with them as a conversation', async () => {
    const helping: ConversationView = { ...drafted, settling: true, turns: [...drafted.turns, { speaker: 'person', text: 'Help me with the assumptions.', at }, { speaker: 'skill', text: 'Who assesses claims?', at }] };
    const settle = vi.fn(async (_p: unknown, _c: string, _part: string, action: object) => ('help' in action ? helping : drafted));
    const client = fakeClient({ settleAssumption: settle as unknown as GatewayClient['settleAssumption'] });
    open(client);
    await userEvent.click(await screen.findByRole('radio', { name: 'Write it out' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'What you have' }), 'Claims.');
    await userEvent.click(screen.getByRole('button', { name: 'Draft it' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Change Adjuster' }));
    const field = screen.getByRole('textbox', { name: 'What Adjuster should be' });
    expect(screen.getByRole('button', { name: 'Change it' })).toBeDisabled();
    await userEvent.type(field, 'Only senior adjusters assess.');
    await userEvent.click(screen.getByRole('button', { name: 'Change it' }));
    expect(settle).toHaveBeenCalledWith(expect.anything(), base.conversation, 'role:Adjuster', { change: 'Only senior adjusters assess.' });

    await userEvent.click(await screen.findByRole('button', { name: 'Ask for help with Example CLM-1' }));
    expect(settle).toHaveBeenLastCalledWith(expect.anything(), base.conversation, '', { help: true });
    expect(await screen.findByText('Who assesses claims?')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Answer in your own words')).toBeInTheDocument();
  });

  it('offers a PDF where the model reads documents, and drafts from it', async () => {
    const client = fakeClient({ talkStart: vi.fn(async () => ({ documents: true })) });
    open(client);
    await userEvent.click(await screen.findByRole('radio', { name: 'Upload a document' }));
    expect(screen.getByPlaceholderText('Drag a PDF here or upload one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft it' })).toBeDisabled();
    const pdf = new File(['%PDF-1.7 a note'], 'note.pdf', { type: 'application/pdf' });
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pdf);
    expect(await screen.findByText(/note\.pdf, \d+ bytes/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Draft it' }));
    expect(client.draftFrom).toHaveBeenCalledWith(expect.anything(), object.iri, composition.method, { file: { name: 'note.pdf', data: btoa('%PDF-1.7 a note') } });
  });

  it('refuses any file but a PDF, saying why', async () => {
    open(fakeClient({ talkStart: vi.fn(async () => ({ documents: true })) }));
    const user = userEvent.setup({ applyAccept: false });
    await user.click(await screen.findByRole('radio', { name: 'Upload a document' }));
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['words'], 'note.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    expect(await screen.findByText('Only a PDF can be uploaded: note.docx is not one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft it' })).toBeDisabled();
  });

  it('shows a draft’s refusal above Draft it, on the start', async () => {
    const client = fakeClient({ draftFrom: vi.fn(async () => Promise.reject(new RefusedError(['What you write is at most 100,000 characters; this is 100,001']))) });
    open(client);
    await userEvent.click(await screen.findByRole('radio', { name: 'Write it out' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'What you have' }), 'Too much.');
    await userEvent.click(screen.getByRole('button', { name: 'Draft it' }));
    expect(await screen.findByText('What you write is at most 100,000 characters; this is 100,001')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How do you want to start?' })).toBeInTheDocument();
  });

  it('has no detectable accessibility violations, starting, talking, reviewing or settling', async () => {
    const { container } = open(fakeClient());
    const scan = async () => (await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).violations;
    await screen.findByRole('heading', { name: 'How do you want to start?' });
    expect(await scan()).toEqual([]);
    await help();
    await screen.findByText('What did you find when you inspected the property?');
    expect(await scan()).toEqual([]);
    await userEvent.type(screen.getByPlaceholderText('Answer in your own words'), 'A burst pipe under the sink.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Review the proposal');
    expect(await scan()).toEqual([]);
  });

  it('has no detectable accessibility violations reviewing assumptions', async () => {
    const { container } = open(fakeClient());
    await userEvent.click(await screen.findByRole('radio', { name: 'Write it out' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'What you have' }), 'Claims.');
    expect((await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).violations).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Draft it' }));
    await screen.findByRole('heading', { name: 'Not in your document' });
    expect((await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).violations).toEqual([]);
  });
});
