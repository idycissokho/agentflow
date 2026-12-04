import { useEffect, useRef, type KeyboardEvent, type SyntheticEvent } from 'react'

import { Icons } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore, type RunStatus } from '@/store/runStore'
import { useUiStore } from '@/store/uiStore'

import { Markdown } from './Markdown'
import { useSendMessage } from './useSendMessage'

function Avatar({ role }: { role: 'user' | 'agent' | 'system' }) {
  if (role === 'user') {
    return (
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mist-100 text-[11px] font-semibold text-slate-800">
        Vous
      </span>
    )
  }
  return (
    <span
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
        role === 'agent'
          ? 'bg-leaf-50 text-leaf-700 ring-1 ring-leaf-200'
          : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
      }`}
    >
      {role === 'agent' ? <Icons.agent size={15} /> : <Icons.alert size={14} />}
    </span>
  )
}

const STATUS_TEXT: Partial<Record<RunStatus, string>> = {
  starting: 'Démarrage…',
  running: "L'agent travaille…",
  awaiting_decision: 'En attente de votre validation',
  failed: "L'exécution a échoué.",
  cancelled: 'Exécution annulée.',
}

/** Chat with the agent (F6): sends the message, then shows the answers streamed by SSE. */
export function ChatPanel() {
  const messages = useRunStore((s) => s.messages)
  const status = useRunStore((s) => s.status)
  const newConversation = useRunStore((s) => s.newConversation)
  const welcome = useCanvasStore(
    (s) =>
      s.nodes.find((n) => n.type === 'input')?.data as { welcome_message?: string } | undefined,
  )?.welcome_message
  const draft = useUiStore((s) => s.draft)
  const setDraft = useUiStore((s) => s.setDraft)
  const focusTick = useUiStore((s) => s.runPanelTick)
  const { send: sendMessage, busy } = useSendMessage()
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  useEffect(() => {
    if (focusTick > 0) input.current?.focus()
  }, [focusTick])

  const send = async () => {
    const message = draft.trim()
    if (!message || busy) return
    setDraft('')
    await sendMessage(message)
  }

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault()
    void send()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void send()
    }
  }

  return (
    <section aria-label="Discussion avec l'agent" className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="af-title">Discussion</h2>
        <button
          type="button"
          onClick={newConversation}
          disabled={busy}
          className="flex items-center gap-1 text-xs text-slate-600 transition hover:text-leaf-700 disabled:opacity-40"
        >
          <Icons.refresh size={13} />
          Nouvelle conversation
        </button>
      </div>
      <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {welcome && messages.length === 0 ? (
          <li className="animate-fade-up rounded-lg border border-dashed border-leaf-200 bg-leaf-50 p-3">
            <p className="text-[11px] font-semibold tracking-wide text-leaf-700 uppercase">
              Message prêt · bloc Entrée
            </p>
            <p className="mt-1 text-sm text-slate-800">« {welcome} »</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void sendMessage(welcome)}
              className="af-btn-primary mt-2.5 !py-1 text-xs"
            >
              <Icons.play size={12} />
              Envoyer ce message
            </button>
          </li>
        ) : null}
        {messages.map((m) => (
          <li
            key={m.id}
            className={`flex animate-fade-up gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}
          >
            <Avatar role={m.role} />
            <div
              className={
                m.role === 'user'
                  ? 'max-w-[85%] rounded-2xl rounded-tr-md bg-gradient-to-br from-leaf-500 to-leaf-600 px-3.5 py-2.5 text-sm whitespace-pre-wrap text-white shadow-sm'
                  : m.role === 'agent'
                    ? 'min-w-0 flex-1 rounded-2xl rounded-tl-md border border-mist-200 bg-mist-50 px-3.5 py-2.5 text-slate-800'
                    : 'min-w-0 flex-1 rounded-2xl rounded-tl-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700'
              }
            >
              <span className="sr-only">
                {m.role === 'user' ? 'Vous : ' : m.role === 'agent' ? 'Agent : ' : 'Erreur : '}
              </span>
              {m.role === 'agent' && m.format === 'markdown' ? (
                <Markdown>{m.content}</Markdown>
              ) : (
                <span className="text-sm whitespace-pre-wrap">{m.content}</span>
              )}
            </div>
          </li>
        ))}
        <div ref={bottom} />
      </ol>
      {STATUS_TEXT[status] ? (
        <p role="status" className="flex items-center gap-2 text-xs">
          {busy ? (
            <span className="flex gap-1" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-leaf-500"
                  style={{ animationDelay: `${String(i * 120)}ms` }}
                />
              ))}
            </span>
          ) : null}
          <span className={busy ? 'text-leaf-700 font-medium' : 'text-slate-600'}>
            {STATUS_TEXT[status]}
          </span>
        </p>
      ) : null}
      <form
        onSubmit={onSubmit}
        className="relative rounded-2xl border border-mist-300 bg-white p-1.5 transition focus-within:border-leaf-500 focus-within:shadow-sm"
      >
        <label htmlFor="chat-input" className="sr-only">
          Message pour l'agent
        </label>
        <textarea
          ref={input}
          id="chat-input"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
          }}
          onKeyDown={onKeyDown}
          rows={3}
          placeholder="Demandez quelque chose à l'agent…  (Entrée pour envoyer)"
          className="w-full resize-none bg-transparent px-2.5 py-2 pr-14 text-sm text-slate-900 placeholder:text-slate-600 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Envoyer"
          disabled={busy || !draft.trim()}
          className="af-btn-primary absolute right-2.5 bottom-2.5 h-9 w-9 justify-center !px-0"
        >
          <Icons.send size={16} />
        </button>
      </form>
    </section>
  )
}
