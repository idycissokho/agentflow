import { useState, type ReactNode } from 'react'

import { ConfigPanel } from '@/features/canvas/ConfigPanel'
import { IssuesList } from '@/features/canvas/IssuesList'
import { RunHistory } from '@/features/workflows/RunHistory'
import { Icons } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'
import { useUiStore } from '@/store/uiStore'

import { ChatPanel } from './ChatPanel'
import { TracePanel } from './TracePanel'

type Tab = 'config' | 'run' | 'history'

/** Right panel: block configuration, or chat + live trace of the execution. */
export function SidePanel() {
  const [tab, setTab] = useState<Tab>('config')
  const selected = useCanvasStore((s) => s.selectedNodeId)
  const status = useRunStore((s) => s.status)
  const runPanelTick = useUiStore((s) => s.runPanelTick)

  // Adjust the tab while rendering when the selection, the run status or the Run button
  // changes (https://react.dev/learn/you-might-not-need-an-effect).
  const [seen, setSeen] = useState({ selected, status, runPanelTick })
  if (seen.selected !== selected || seen.status !== status || seen.runPanelTick !== runPanelTick) {
    setSeen({ selected, status, runPanelTick })
    if (runPanelTick !== seen.runPanelTick) setTab('run')
    else if (selected && selected !== seen.selected) setTab('config')
    else if (status === 'starting' && seen.status !== 'starting') setTab('run')
  }

  const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'config', label: 'Configuration', icon: <Icons.sliders size={15} /> },
    { id: 'run', label: 'Exécution', icon: <Icons.terminal size={15} /> },
    { id: 'history', label: 'Historique', icon: <Icons.history size={15} /> },
  ]

  return (
    <div className="flex h-full flex-col">
      <div
        role="tablist"
        aria-label="Panneau latéral"
        className="flex shrink-0 gap-5 border-b border-mist-200 px-4"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => {
              setTab(t.id)
            }}
            className={`-mb-px flex items-center gap-1.5 border-b-2 py-3 text-[13px] font-medium transition ${
              tab === t.id
                ? 'border-leaf-500 text-leaf-700'
                : 'border-transparent text-slate-500 hover:border-mist-300 hover:text-slate-800'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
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
        <div id="panel-run" role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-4 p-4">
          <div className="min-h-0 flex-[3]">
            <ChatPanel />
          </div>
          <div className="min-h-0 flex-[2] overflow-y-auto">
            <h2 className="af-title mb-2">Trace des outils</h2>
            <TracePanel />
          </div>
        </div>
      )}
    </div>
  )
}
