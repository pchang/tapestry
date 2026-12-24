import { useEffect, useId, useRef, useState } from 'react';
import { Avatar, Modal, ModalBody, ModalHeader } from '@patternfly/react-core';
import MessageBar from '@patternfly/chatbot/dist/dynamic/MessageBar';
import MessageBox from '@patternfly/chatbot/dist/dynamic/MessageBox';
import Message from '@patternfly/chatbot/dist/dynamic/Message';
import type { ViewNode } from '@pablo/pack-patternfly/catalog';
import { ViewRenderer } from '@pablo/pack-patternfly/renderer';
import { RefusedError, type CommitResult, type ConversationView, type MethodComposition } from '../data/client';
import type { ProcessRecord, ProcessSnapshot } from '../processes/processes';
import { usePrincipal } from '../principal/PrincipalProvider';
import { GUIDE_AVATAR, product } from '../config/product';
import './TalkPage.css';

/**
 * A guide's message, pictured with Pablo's portrait mark (design system spec 5.1, Talk it through). PatternFly's chatbot always
 * draws its own icon for a bot, so its avatar is hidden and the mark is set beside the message, in the chatbot's own avatar
 * classes so it keeps their size, roundness and place. The picture is decorative: the message is named for the guide.
 */
function GuideMessage(props: Omit<Parameters<typeof Message>[0], 'role' | 'avatar' | 'isAvatarHidden'>) {
  return (
    <div className="app-talk__guide">
      <Avatar src={`${import.meta.env.BASE_URL}${GUIDE_AVATAR}`} alt="" className="pf-chatbot__message-avatar pf-chatbot__message-avatar--round" />
      <Message {...props} role="bot" isAvatarHidden />
    </div>
  );
}
import { buildTalkMinimize, buildTalkReview, buildTalkStart, discardedConversationNotice, processProgress, QUICK_RESPONSES, TALK_FIELDS, talkStartChoice, talkTitle, type TalkState } from './composeView';

const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const reasonsOf = (e: unknown) => (e instanceof RefusedError ? e.reasons : [String(e)]);

/**
 * Talk it through (design system spec 5.1): a large modal titled with the method and the object, with Minimize beside its
 * close button, opening over the page as every method does. It opens on three ways in,
 * asking nothing of the model until one is chosen: a text or a PDF is drafted from in one go, its assumptions reviewed
 * first; help starts the conversation. A conversation already under way opens where it was. The page holds the conversation of
 * the method's asking skill in PatternFly's chatbot components, laid in the page. The skill's questions are bot
 * messages with why each is asked; the person answers in the Message bar or with a quick response. Once the skill has
 * enough, the page continues as Review a draft below the conversation. The conversation is kept on the server, so a
 * reload or a restore opens it where it was.
 */
export function TalkPage({
  composition,
  onDone,
  onCancel,
  process,
  onChange,
  onMinimize,
}: {
  composition: MethodComposition;
  onDone: (composition: MethodComposition, result: CommitResult) => void;
  onCancel: (notice?: ViewNode) => void;
  process?: ProcessRecord;
  onChange?: (snapshot: Partial<ProcessSnapshot>) => void;
  onMinimize?: () => void;
}) {
  const { client, principal, name } = usePrincipal();
  const [state, setState] = useState<TalkState>({ status: 'starting' });
  // The answer just sent, shown at once while the next question comes.
  const [sending, setSending] = useState<string>();
  const [problems, setProblems] = useState<string[]>();
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // The start's fields, and the sentence changing an assumption. None is a method input.
  const [values, setValues] = useState<Record<string, string>>({});
  // The assumption whose change field is open.
  const [changing, setChanging] = useState<string>();
  // One request per page: carrying on asks the model, which is paid for and recorded, so a remount must not ask again.
  const starting = useRef<Promise<TalkState>>(undefined);
  const end = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    let cancelled = false;
    const carryOn = () => client.talk(principal, composition.object.iri, composition.method).then((conversation): TalkState => ({ status: 'open', conversation }));
    // A restored process reads its conversation back, then carries it on where it was: talk never starts a second one.
    // Otherwise the page opens on three ways in, unless a conversation is already under way (design system spec 5.1).
    starting.current ??= process?.conversation
      ? client.conversation(principal, process.conversation).then((c) => (c.status === 'open' ? carryOn() : { status: 'open', conversation: c }))
      : client.talkStart(principal, composition.object.iri, composition.method).then((start) => (start.conversation ? carryOn() : { status: 'choosing', documents: start.documents }));
    starting.current.then(
      (next) => !cancelled && setState(next),
      (e: unknown) => !cancelled && setState({ status: 'refused', reasons: reasonsOf(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [client, principal, composition]);

  const conversation = state.status === 'open' ? state.conversation : undefined;
  useEffect(() => {
    onChange?.({
      values: {},
      ...(conversation ? { conversation: conversation.conversation } : {}),
      progress: processProgress(composition, { status: 'incomplete' }, {}, { talk: state }),
    });
    end.current?.scrollIntoView?.({ block: 'end' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, sending]);

  const answer = (text: string) => {
    if (!conversation || sending !== undefined || !text.trim()) return;
    setSending(text.trim());
    setProblems(undefined);
    client.answer(principal, conversation.conversation, text).then(
      (next) => {
        setSending(undefined);
        setState({ status: 'open', conversation: next });
      },
      (e: unknown) => {
        setSending(undefined);
        setProblems(reasonsOf(e));
        // What the person said is kept on the server even when the model fails; read it back so the page shows it.
        client.conversation(principal, conversation.conversation).then(
          (c) => setState({ status: 'open', conversation: c }),
          () => undefined,
        );
      },
    );
  };

  const settled = (next: Promise<ConversationView>, said?: string) => {
    if (!conversation) return;
    setSending(said);
    setSubmitting(true);
    setProblems(undefined);
    next.then(
      (c) => {
        setSending(undefined);
        setSubmitting(false);
        setChanging(undefined);
        setValues((v) => ({ ...v, [TALK_FIELDS.change]: '' }));
        setState({ status: 'open', conversation: c });
      },
      (e: unknown) => {
        setSending(undefined);
        setSubmitting(false);
        setProblems(reasonsOf(e));
        client.conversation(principal, conversation.conversation).then(
          (c) => setState({ status: 'open', conversation: c }),
          () => undefined,
        );
      },
    );
  };

  const settle = (part: string, how: 'accept' | 'change' | 'send' | 'help') => {
    if (!conversation || submitting) return;
    if (how === 'change') {
      setChanging(part || undefined);
      setValues((v) => ({ ...v, [TALK_FIELDS.change]: '' }));
      return;
    }
    if (how === 'accept')
      return settled(
        client.settleAssumption(principal, conversation.conversation, part, {
          accept: true,
        }),
      );
    if (how === 'help')
      return settled(
        client.settleAssumption(principal, conversation.conversation, '', {
          help: true,
        }),
        'Help me with the assumptions.',
      );
    const sentence = values[TALK_FIELDS.change]?.trim();
    const label = conversation.proposal?.assumptions?.find((a) => a.part === part)?.label ?? part;
    if (sentence)
      settled(
        client.settleAssumption(principal, conversation.conversation, part, {
          change: sentence,
        }),
        `About ${label}: ${sentence}`,
      );
  };

  /** Draft it, or Start for help (design system spec 5.1, Three ways in). */
  const begin = () => {
    if (state.status !== 'choosing' || submitting) return;
    const choice = talkStartChoice(values, state.documents);
    if (!choice) return;
    setSubmitting(true);
    setProblems(undefined);
    const started = choice === 'help' ? client.talk(principal, composition.object.iri, composition.method) : client.draftFrom(principal, composition.object.iri, composition.method, choice);
    started.then(
      (c) => {
        setSubmitting(false);
        setState({ status: 'open', conversation: c });
      },
      (e: unknown) => {
        setSubmitting(false);
        setProblems(reasonsOf(e));
        // A draft the model could not finish is kept, so the page opens on it where it was.
        client.talkStart(principal, composition.object.iri, composition.method).then(
          (start) => start.conversation && setState({ status: 'open', conversation: start.conversation }),
          () => undefined,
        );
      },
    );
  };

  const turns = conversation?.turns ?? [];
  const last = turns.at(-1);
  const waiting = sending !== undefined || state.status === 'starting';
  // While the skill asks about the assumptions, the person answers again, the proposal standing below.
  const talking = Boolean(conversation && conversation.status === 'open' && (!conversation.proposal || conversation.settling));
  const canAnswer = Boolean(talking && !waiting && last?.speaker === 'skill');
  // Only the skill's latest question takes a quick response.
  const lastQuestion = canAnswer ? turns.length - 1 : -1;
  const firstName = name.trim().split(/\s+/)[0];

  return (
    <Modal variant="large" isOpen onClose={() => onCancel()} aria-labelledby={titleId} className="app-talk-modal">
      <ModalHeader
        title={talkTitle(composition)}
        labelId={titleId}
        description={composition.object.title}
        help={onMinimize ? <ViewRenderer view={buildTalkMinimize()} host={{ onIntent: (intent) => intent === 'minimize' && onMinimize() }} /> : undefined}
      />
      <ModalBody>
        <div className="app-talk">
          {state.status === 'choosing' && (
            <ViewRenderer
              view={buildTalkStart(composition, state.documents, values, {
                drafting: submitting,
                problems,
              })}
              host={{
                values,
                onField: (field, value) => setValues((v) => ({ ...v, [field]: value })),
                onIntent: (intent) => (intent === 'cancel' ? onCancel() : intent === 'submit' ? begin() : undefined),
              }}
            />
          )}
          {state.status !== 'refused' && state.status !== 'choosing' && (
            <div className="app-talk__conversation">
              <MessageBox ariaLabel="Conversation">
                {turns.map((t, i) =>
                  t.speaker === 'skill' ? (
                    <GuideMessage
                      key={i}
                      // Each message is a landmark of its own, so each is named apart: by its place in the conversation.
                      aria-label={`${conversation?.skillLabel ?? product.name}, message ${i + 1}`}
                      isLiveRegion={i === turns.length - 1}
                      timestamp={time(t.at)}
                      name={conversation?.skillLabel ?? product.name}
                      content={t.text}
                      extraContent={
                        t.why
                          ? {
                              afterMainContent: <small className="app-talk__why">{t.why}</small>,
                            }
                          : undefined
                      }
                      quickResponses={
                        i === lastQuestion
                          ? QUICK_RESPONSES.map((r) => ({
                              id: r,
                              content: r,
                              onClick: () => answer(r),
                            }))
                          : undefined
                      }
                    />
                  ) : (
                    <Message key={i} aria-label={`${firstName}, message ${i + 1}`} isLiveRegion={false} timestamp={time(t.at)} role="user" name={firstName} isAvatarHidden content={t.text} />
                  ),
                )}
                {sending !== undefined && <Message aria-label={`${firstName}, message ${turns.length + 1}`} role="user" name={firstName} isAvatarHidden content={sending} />}
                {waiting && (
                  <GuideMessage
                    aria-label="The next message, on its way"
                    name={conversation?.skillLabel ?? product.name}
                    isLoading
                    content=""
                    loadingWord="Thinking of the next question"
                  />
                )}
                <div ref={end} />
              </MessageBox>
              {talking && <MessageBar onSendMessage={(m) => answer(String(m))} placeholder="Answer in your own words" hasAttachButton={false} alwayShowSendButton isSendButtonDisabled={!canAnswer} />}
            </div>
          )}
          {state.status !== 'choosing' && (
            <ViewRenderer
              view={buildTalkReview(composition, state, {
                submitting,
                problems,
                confirmingDiscard,
                changing,
                values,
              })}
              host={{
                values,
                onField: (field, value) => setValues((v) => ({ ...v, [field]: value })),
                onSettle: settle,
                onIntent: (intent) => {
                  if (intent === 'cancel') return onCancel();
                  if (intent === 'minimize') return onMinimize?.();
                  if (intent === 'edit') return setConfirmingDiscard(false);
                  if (!conversation || submitting) return;
                  if (intent === 'discard') {
                    if (!confirmingDiscard) return setConfirmingDiscard(true);
                    setSubmitting(true);
                    client.discardConversation(principal, conversation.conversation).then(
                      (c) => onCancel(discardedConversationNotice(c)),
                      (e: unknown) => {
                        setSubmitting(false);
                        setConfirmingDiscard(false);
                        setProblems(reasonsOf(e));
                      },
                    );
                    return;
                  }
                  if (intent !== 'submit' || !conversation.proposal) return;
                  const { proposal } = conversation;
                  setSubmitting(true);
                  setProblems(undefined);
                  const inputs = Object.fromEntries(proposal.values.map((v) => [v.name, v.value]));
                  client.commit(principal, composition.object.iri, composition.method, inputs, undefined, undefined, proposal.proposal).then(
                    (result) => onDone(composition, result),
                    (e: unknown) => {
                      setSubmitting(false);
                      setProblems(reasonsOf(e));
                    },
                  );
                },
              }}
            />
          )}
        </div>
      </ModalBody>
    </Modal>
  );
}
