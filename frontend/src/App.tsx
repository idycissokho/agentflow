import { ReactFlowProvider } from '@xyflow/react'

import { useHealth } from '@/api/queries'
import { Canvas } from '@/features/canvas/Canvas'
import { ConfigPanel } from '@/features/canvas/ConfigPanel'
import { IssuesList } from '@/features/canvas/IssuesList'
import { Palette } from '@/features/canvas/Palette'
import { WorkflowToolbar } from '@/features/workflows/WorkflowToolbar'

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
            className="overflow-y-auto border-l border-slate-200 bg-white p-4"
          >
            <IssuesList />
            <ConfigPanel />
          </aside>
        </main>
      </div>
    </ReactFlowProvider>
  )
}
