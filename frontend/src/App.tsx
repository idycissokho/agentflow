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
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
      }`}
    >
      {label}
    </span>
  )
}

export default function App() {
  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-slate-50 text-slate-900">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
          <h1 className="text-lg font-semibold">AgentFlow</h1>
          <ApiStatus />
          <div className="ml-4">
            <WorkflowToolbar />
          </div>
        </header>
        <main className="grid min-h-0 flex-1 grid-cols-[15rem_1fr_24rem]">
          <aside
            aria-label="Palette de blocs"
            className="overflow-y-auto border-r border-slate-200 bg-white p-3"
          >
            <Palette />
          </aside>
          <section aria-label="Canevas" className="min-h-0">
            <Canvas />
          </section>
          <aside
            aria-label="Panneau latéral"
            className="min-h-0 border-l border-slate-200 bg-white"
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
