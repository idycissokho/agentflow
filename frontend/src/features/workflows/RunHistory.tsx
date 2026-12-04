import { useState } from 'react'

import { useFetchRun, useRuns } from '@/api/queries'
import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'

const STATUS: Record<string, { label: string; className: string }> = {
  completed: { label: 'terminé', className: 'bg-emerald-500/15 text-emerald-300' },
  failed: { label: 'échec', className: 'bg-rose-100 text-rose-200' },
  cancelled: { label: 'annulé', className: 'bg-white/10 text-slate-300' },
  awaiting_decision: { label: 'en attente', className: 'bg-amber-500/15 text-amber-300' },
  running: { label: 'en cours', className: 'bg-sky-500/15 text-sky-300' },
  pending: { label: 'en file', className: 'bg-sky-500/15 text-sky-300' },
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })

/** Executions of the saved workflow (F8); a click replays one on the canvas and in the chat. */
export function RunHistory({ onOpen }: { onOpen: () => void }) {
  const workflowId = useCanvasStore((s) => s.workflowId)
  const saved = useCanvasStore((s) => s.version !== null)
  const runs = useRuns(saved ? workflowId : null)
  const fetchRun = useFetchRun()
  const replay = useRunStore((s) => s.replay)
  const current = useRunStore((s) => s.runId)
  const [error, setError] = useState<string | null>(null)

  if (!saved) {
    return (
      <p className="text-sm text-slate-500">Enregistrez le workflow pour voir ses exécutions.</p>
    )
  }

  const open = async (runId: string) => {
    try {
      replay(await fetchRun(runId))
      setError(null)
      onOpen()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section aria-label="Historique des exécutions" className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Exécutions</h2>
        <button
          type="button"
          onClick={() => void runs.refetch()}
          className="text-xs text-brand-300 hover:underline"
        >
          Actualiser
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      ) : null}
      {runs.isPending ? <p className="text-sm text-slate-500">Chargement…</p> : null}
      {runs.data?.length === 0 ? (
        <p className="text-sm text-slate-500">Aucune exécution pour ce workflow.</p>
      ) : null}
      <ul className="space-y-1">
        {(runs.data ?? []).map((run) => {
          const status = STATUS[run.status] ?? { label: run.status, className: 'bg-white/[0.05]' }
          return (
            <li key={run.run_id}>
              <button
                type="button"
                onClick={() => void open(run.run_id)}
                aria-current={run.run_id === current ? 'true' : undefined}
                className="w-full rounded-md border border-white/[0.08] px-2 py-1.5 text-left text-xs hover:border-white/20 focus:ring-2 focus:ring-brand-500/40 focus:outline-none aria-[current=true]:border-brand-500/60"
              >
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-1.5 py-0.5 font-medium ${status.className}`}>
                    {status.label}
                  </span>
                  <span className="text-slate-500">{when(run.created_at)}</span>
                </span>
                <span className="mt-1 block truncate font-medium text-slate-100">
                  {run.message}
                </span>
                {run.summary ? (
                  <span className="block truncate text-slate-500">{run.summary}</span>
                ) : null}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
