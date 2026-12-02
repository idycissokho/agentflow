import { useState } from 'react'

import { ConfigPanel } from '@/features/canvas/ConfigPanel'
import { IssuesList } from '@/features/canvas/IssuesList'
import { RunHistory } from '@/features/workflows/RunHistory'
import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'

import { ChatPanel } from './ChatPanel'
import { TracePanel } from './TracePanel'

type Tab = 'config' | 'run' | 'history'

/** Right panel: block configuration, or chat + live trace of the execution. */
export function SidePanel() {
  const [tab, setTab] = useState<Tab>('config')
  const selected = useCanvasStore((s) => s.selectedNodeId)
  const status = useRunStore((s) => s.status)

  // Adjust the tab while rendering when the selection or the run status changes
  // (https://react.dev/learn/you-might-not-need-an-effect).
  const [seen, setSeen] = useState({ selected, status })
  if (seen.selected !== selected || seen.status !== status) {
    setSeen({ selected, status })
    if (selected && selected !== seen.selected) setTab('config')
    else if (status === 'starting' && seen.status !== 'starting') setTab('run')
  }

  const tabClass = (t: Tab) =>
    `flex-1 border-b-2 px-3 py-2 text-sm font-medium ${
      tab === t ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'
    }`

  return (
    <div className="flex h-full flex-col">
      <div role="tablist" aria-label="Panneau latéral" className="flex border-b border-slate-200">
        <button
          role="tab"
          type="button"
          aria-selected={tab === 'config'}
          aria-controls="panel-config"
          className={tabClass('config')}
          onClick={() => {
            setTab('config')
          }}
        >
          Configuration
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === 'run'}
          aria-controls="panel-run"
          className={tabClass('run')}
          onClick={() => {
            setTab('run')
          }}
        >
          Exécution
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === 'history'}
          aria-controls="panel-history"
          className={tabClass('history')}
          onClick={() => {
            setTab('history')
          }}
        >
          Historique
        </button>
      </div>
      {tab === 'history' ? (
        <div id="panel-history" role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-4">
          <RunHistory
            onOpen={() => {
              setTab('run')
            }}
          />
        </div>
      ) : tab === 'config' ? (
        <div id="panel-config" role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-4">
          <IssuesList />
          <ConfigPanel />
        </div>
      ) : (
        <div id="panel-run" role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="min-h-0 flex-[3]">
            <ChatPanel />
          </div>
          <div className="min-h-0 flex-[2] overflow-y-auto">
            <h2 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Trace
            </h2>
            <TracePanel />
          </div>
        </div>
      )}
    </div>
  )
}
