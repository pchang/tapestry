import { useEffect, useRef, useState } from 'react';
import MessageBar from '@patternfly/chatbot/dist/dynamic/MessageBar';
import MessageBox from '@patternfly/chatbot/dist/dynamic/MessageBox';
import Message from '@patternfly/chatbot/dist/dynamic/Message';
import RobotIcon from '@patternfly/react-icons/dist/esm/icons/robot-icon';
import type { ViewNode } from '@tapestry/pack-patternfly/catalog';
import { ViewRenderer } from '@tapestry/pack-patternfly/renderer';
import { RefusedError, type CommitResult, type ConversationView, type MethodComposition } from '../data/client';
import type { ProcessRecord, ProcessSnapshot } from '../processes/processes';
import { usePrincipal } from '../principal/PrincipalProvider';
import { product } from '../config/product';
import './TalkPage.css';
import { buildTalkHeading, buildTalkReview, discardedConversationNotice, processProgress, QUICK_RESPONSES, type TalkState } from './composeView';

const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const reasonsOf = (e: unknown) => (e instanceof RefusedError ? e.reasons : [String(e)]);

/**
 * Talk it through (design system spec 5.1): a page titled with the method and the object, holding the conversation of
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
  // One request per page: starting asks the model, which is paid for and recorded, so a remount must not ask again.
  const starting = useRef<Promise<ConversationView>>(undefined);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    // A restored process reads its conversation back, then carries it on where it was: talk never starts a second one.
    starting.current ??= process?.conversation
      ? client.conversation(principal, process.conversation).then((c) => (c.status === 'open' ? client.talk(principal, composition.object.iri, composition.method) : c))
      : client.talk(principal, composition.object.iri, composition.method);
    starting.current.then(
      (conversation) => !cancelled && setState({ status: 'open', conversation }),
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
        client.conversation(principal, conversation.conversation).then((c) => setState({ status: 'open', conversation: c }), () => undefined);
      },
    );
  };

  const turns = conversation?.turns ?? [];
  const last = turns.at(-1);
  const waiting = sending !== undefined || state.status === 'starting';
  const canAnswer = Boolean(conversation && conversation.status === 'open' && !conversation.proposal && !waiting && last?.speaker === 'skill');
  // Only the skill's latest question takes a quick response.
  const lastQuestion = canAnswer ? turns.length - 1 : -1;
  const firstName = name.trim().split(/\s+/)[0];

  return (
    <div className="app-talk">
      <ViewRenderer view={buildTalkHeading(composition, Boolean(onMinimize))} host={{ onIntent: (intent) => intent === 'minimize' && onMinimize?.() }} />
      {state.status !== 'refused' && (
        <div className="app-talk__conversation">
          <MessageBox ariaLabel="Conversation">
            {turns.map((t, i) =>
              t.speaker === 'skill' ? (
                <Message
                  key={i}
                  // Each message is a landmark of its own, so each is named apart: by its place in the conversation.
                  aria-label={`${conversation?.skillLabel ?? product.name}, message ${i + 1}`}
                  isLiveRegion={i === turns.length - 1}
                  timestamp={time(t.at)}
                  role="bot"
                  name={conversation?.skillLabel ?? product.name}
                  avatar={<RobotIcon />}
                  content={t.text}
                  extraContent={t.why ? { afterMainContent: <small className="app-talk__why">{t.why}</small> } : undefined}
                  quickResponses={i === lastQuestion ? QUICK_RESPONSES.map((r) => ({ id: r, content: r, onClick: () => answer(r) })) : undefined}
                />
              ) : (
                <Message key={i} aria-label={`${firstName}, message ${i + 1}`} isLiveRegion={false} timestamp={time(t.at)} role="user" name={firstName} isAvatarHidden content={t.text} />
              ),
            )}
            {sending !== undefined && <Message aria-label={`${firstName}, message ${turns.length + 1}`} role="user" name={firstName} isAvatarHidden content={sending} />}
            {waiting && <Message aria-label="The next message, on its way" role="bot" name={conversation?.skillLabel ?? product.name} avatar={<RobotIcon />} isLoading content="" loadingWord="Thinking of the next question" />}
            <div ref={end} />
          </MessageBox>
          {conversation?.status === 'open' && !conversation.proposal && (
            <MessageBar onSendMessage={(m) => answer(String(m))} placeholder="Answer in your own words" hasAttachButton={false} alwayShowSendButton isSendButtonDisabled={!canAnswer} />
          )}
        </div>
      )}
      <ViewRenderer
        view={buildTalkReview(composition, state, { submitting, problems, confirmingDiscard })}
        host={{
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
    </div>
  );
}
