import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'

import { ApiError } from '@/api/client'
import { useStartRun } from '@/api/queries'
import { useSaveCurrent } from '@/features/workflows/useSaveCurrent'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore, type RunStatus } from '@/store/runStore'

import { Markdown } from './Markdown'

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
        <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Discussion</h2>
        <button
          type="button"
          onClick={newConversation}
          disabled={busy}
          className="text-xs text-indigo-700 hover:underline disabled:opacity-50"
        >
          Nouvelle conversation
        </button>
      </div>
      <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-live="polite">
        {welcome ? (
          <li className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">{welcome}</li>
        ) : null}
        {messages.map((m) => (
          <li
            key={m.id}
            className={
              m.role === 'user'
                ? 'ml-8 rounded-md bg-indigo-600 px-3 py-2 text-sm whitespace-pre-wrap text-white'
                : m.role === 'agent'
                  ? 'mr-4 rounded-md border border-slate-200 bg-white px-3 py-2'
                  : 'rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800'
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
          </li>
        ))}
        <div ref={bottom} />
      </ol>
      {STATUS_TEXT[status] ? (
        <p role="status" className="text-xs text-slate-600">
          {busy ? <span className="mr-1 inline-block animate-pulse">●</span> : null}
          {STATUS_TEXT[status]}
        </p>
      ) : null}
      <form onSubmit={onSubmit} className="space-y-2">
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
          placeholder="Votre demande… (Entrée pour envoyer, Maj+Entrée pour un saut de ligne)"
          className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="w-full rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Envoyer
        </button>
      </form>
    </section>
  )
}
