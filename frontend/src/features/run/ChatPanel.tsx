import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'

import { ApiError } from '@/api/client'
import { useStartRun } from '@/api/queries'
import { useSaveCurrent } from '@/features/workflows/useSaveCurrent'
import { Icons } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore, type RunStatus } from '@/store/runStore'

import { Markdown } from './Markdown'

function Avatar({ role }: { role: 'user' | 'agent' | 'system' }) {
  if (role === 'user') {
    return (
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/10 text-[11px] font-semibold text-slate-200">
        Vous
      </span>
    )
  }
  return (
    <span
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
        role === 'agent'
          ? 'bg-brand-500/15 text-brand-300 ring-1 ring-brand-500/30'
          : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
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

const BUSY: readonly RunStatus[] = ['starting', 'running', 'awaiting_decision']

/** Chat with the agent (F6): sends the message, then shows the answers streamed by SSE. */
export function ChatPanel() {
  const messages = useRunStore((s) => s.messages)
  const status = useRunStore((s) => s.status)
  const threadId = useRunStore((s) => s.threadId)
  const { begin, attach, fail, newConversation } = useRunStore.getState()
  const welcome = useCanvasStore(
    (s) =>
      s.nodes.find((n) => n.type === 'input')?.data as { welcome_message?: string } | undefined,
  )?.welcome_message
  const memory = useCanvasStore(
    (s) => s.nodes.find((n) => n.type === 'agent')?.data as { memory?: boolean } | undefined,
  )?.memory
  const setIssues = useIssuesStore((s) => s.setIssues)
  const { save } = useSaveCurrent()
  const startRun = useStartRun()
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  const busy = BUSY.includes(status)

  const send = async () => {
    const message = draft.trim()
    if (!message || busy) return
    setDraft('')
    begin(message)
    const { dirty, version, workflowId } = useCanvasStore.getState()
    if (dirty || version === null) {
      const saved = await save()
      if (!saved.ok) {
        fail(saved.message ?? 'Enregistrement annulé.')
        return
      }
    }
    try {
      const run = await startRun.mutateAsync({
        workflowId,
        message,
        threadId: memory === false ? null : threadId,
      })
      attach(run.run_id, run.thread_id)
    } catch (e) {
      if (e instanceof ApiError && e.issues.length > 0) {
        setIssues(e.issues)
        fail('Workflow invalide : corrigez les blocs signalés sur le canevas.')
      } else {
        fail(e instanceof Error ? e.message : String(e))
      }
    }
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
          className="flex items-center gap-1 text-xs text-slate-400 transition hover:text-brand-300 disabled:opacity-40"
        >
          <Icons.refresh size={13} />
          Nouvelle conversation
        </button>
      </div>
      <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {welcome ? (
          <li className="flex animate-fade-up gap-2.5">
            <Avatar role="agent" />
            <div className="rounded-2xl rounded-tl-md border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-sm text-slate-300">
              {welcome}
            </div>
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
                  ? 'max-w-[85%] rounded-2xl rounded-tr-md bg-gradient-to-br from-brand-300 to-brand-500 px-3.5 py-2.5 text-sm whitespace-pre-wrap text-ink-950 shadow-[0_8px_24px_-10px_rgba(118,185,0,0.7)]'
                  : m.role === 'agent'
                    ? 'min-w-0 flex-1 rounded-2xl rounded-tl-md border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-slate-200'
                    : 'min-w-0 flex-1 rounded-2xl rounded-tl-md border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200'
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
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-400"
                  style={{ animationDelay: `${String(i * 120)}ms` }}
                />
              ))}
            </span>
          ) : null}
          <span className={busy ? 'af-shimmer font-medium' : 'text-slate-400'}>
            {STATUS_TEXT[status]}
          </span>
        </p>
      ) : null}
      <form
        onSubmit={onSubmit}
        className="relative rounded-2xl border border-white/10 bg-ink-950/70 p-1.5 transition focus-within:border-brand-500/60 focus-within:shadow-[0_0_0_4px_rgba(118,185,0,0.12)]"
      >
        <label htmlFor="chat-input" className="sr-only">
          Message pour l'agent
        </label>
        <textarea
          id="chat-input"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
          }}
          onKeyDown={onKeyDown}
          rows={3}
          placeholder="Demandez quelque chose à l'agent…  (Entrée pour envoyer)"
          className="w-full resize-none bg-transparent px-2.5 py-2 pr-14 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none"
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
