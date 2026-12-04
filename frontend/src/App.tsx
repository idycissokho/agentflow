import { useQueryClient } from '@tanstack/react-query'
import { ReactFlowProvider } from '@xyflow/react'
import { useEffect } from 'react'

import { keys, useHealth } from '@/api/queries'
import { Canvas } from '@/features/canvas/Canvas'
import { Palette } from '@/features/canvas/Palette'
import { ReviewDialog } from '@/features/run/ReviewDialog'
import { SidePanel } from '@/features/run/SidePanel'
import { useRunEvents } from '@/features/run/useRunEvents'
import { WorkflowToolbar } from '@/features/workflows/WorkflowToolbar'
import { Logo } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'

const SETTLED = new Set(['completed', 'failed', 'cancelled', 'awaiting_decision'])

/** Keeps the SSE subscription of the current run open, whatever tab is shown. */
function RunEvents() {
  useRunEvents(useRunStore((s) => s.runId))
  const status = useRunStore((s) => s.status)
  const workflowId = useCanvasStore((s) => s.workflowId)
  const client = useQueryClient()
  useEffect(() => {
    if (SETTLED.has(status)) void client.invalidateQueries({ queryKey: keys.runs(workflowId) })
  }, [status, workflowId, client])
  return null
}

function ApiStatus() {
  const health = useHealth()
  const ok = health.data?.status === 'ok'
  const label = health.isPending ? 'API…' : ok ? 'API connectée' : 'API injoignable'
  return (
    <span
      role="status"
      className={`af-chip ${
        ok
          ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
          : 'border-rose-400/25 bg-rose-400/10 text-rose-300'
      }`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {ok ? (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        ) : null}
        <span
          className={`relative inline-flex h-1.5 w-1.5 rounded-full ${ok ? 'bg-emerald-400' : 'bg-rose-400'}`}
        />
      </span>
      {label}
    </span>
  )
}

export default function App() {
  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-ink-950 text-slate-200">
        <header className="relative z-10 flex flex-wrap items-center gap-4 border-b border-white/[0.06] bg-ink-900/80 px-5 py-2.5 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <Logo />
            <div className="leading-tight">
              <h1 className="text-[15px] font-semibold tracking-tight text-white">
                Agent<span className="text-brand-400">Flow</span>
              </h1>
              <p className="text-[10px] tracking-wide text-slate-500">
                Composez · exécutez · supervisez
              </p>
            </div>
          </div>
          <ApiStatus />
          <div className="ml-auto">
            <WorkflowToolbar />
          </div>
          <div
            className="pointer-events-none absolute inset-x-0 -bottom-px h-px"
            style={{
              background:
                'linear-gradient(90deg, transparent, rgba(166,227,60,0.5), rgba(34,211,238,0.4), transparent)',
            }}
            aria-hidden="true"
          />
        </header>
        <main className="grid min-h-0 flex-1 grid-cols-[16rem_1fr_26rem]">
          <aside
            aria-label="Palette de blocs"
            className="overflow-y-auto border-r border-white/[0.06] bg-ink-900/60 p-4"
          >
            <Palette />
          </aside>
          <section aria-label="Canevas" className="min-h-0 bg-ink-950">
            <Canvas />
          </section>
          <aside
            aria-label="Panneau latéral"
            className="min-h-0 border-l border-white/[0.06] bg-ink-900/60"
          >
            <SidePanel />
          </aside>
        </main>
        <RunEvents />
        <ReviewDialog />
      </div>
    </ReactFlowProvider>
  )
}
