import { useQueryClient } from '@tanstack/react-query'
import { ReactFlowProvider } from '@xyflow/react'
import { useEffect } from 'react'

import { keys, useHealth } from '@/api/queries'
import { Canvas } from '@/features/canvas/Canvas'
import { Palette } from '@/features/canvas/Palette'
import { ReviewDialog } from '@/features/run/ReviewDialog'
import { RunButton } from '@/features/run/RunButton'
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
        ok ? 'border-leaf-200 bg-leaf-50 text-leaf-700' : 'border-rose-200 bg-rose-50 text-rose-700'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-leaf-500' : 'bg-rose-500'}`} />
      <span className="sr-only xl:not-sr-only">{label}</span>
    </span>
  )
}

export default function App() {
  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-mist-50 text-slate-800">
        <header className="flex h-14 shrink-0 flex-nowrap items-center gap-2 border-b border-mist-200 bg-white px-3 xl:gap-4 xl:px-4">
          <div className="flex items-center gap-2.5">
            <Logo size={28} />
            <span className="hidden text-[15px] font-semibold tracking-tight text-slate-900 lg:inline">
              AgentFlow
            </span>
          </div>
          <span className="h-6 w-px bg-mist-200" aria-hidden="true" />
          <ApiStatus />
          <div className="ml-auto min-w-0">
            <WorkflowToolbar />
          </div>
          <span className="h-6 w-px bg-mist-200" aria-hidden="true" />
          <RunButton />
        </header>
        <main className="grid min-h-0 flex-1 grid-cols-[12.5rem_1fr_21rem] xl:grid-cols-[15rem_1fr_25rem]">
          <aside
            aria-label="Palette de blocs"
            className="overflow-y-auto border-r border-mist-200 bg-white p-3"
          >
            <Palette />
          </aside>
          <section aria-label="Canevas" className="min-h-0 bg-mist-50">
            <Canvas />
          </section>
          <aside aria-label="Panneau latéral" className="min-h-0 border-l border-mist-200 bg-white">
            <SidePanel />
          </aside>
        </main>
        <RunEvents />
        <ReviewDialog />
      </div>
    </ReactFlowProvider>
  )
}
