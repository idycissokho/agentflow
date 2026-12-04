import { useState, type ReactNode } from 'react'

import { ConfigPanel } from '@/features/canvas/ConfigPanel'
import { IssuesList } from '@/features/canvas/IssuesList'
import { RunHistory } from '@/features/workflows/RunHistory'
import { Icons } from '@/lib/icons'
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

  const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'config', label: 'Configuration', icon: <Icons.sliders size={15} /> },
    { id: 'run', label: 'Exécution', icon: <Icons.terminal size={15} /> },
    { id: 'history', label: 'Historique', icon: <Icons.history size={15} /> },
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="p-3 pb-0">
        <div
          role="tablist"
          aria-label="Panneau latéral"
          className="flex gap-1 rounded-xl border border-white/[0.07] bg-ink-950/60 p-1"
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
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium transition ${
                tab === t.id
                  ? 'bg-white/[0.08] text-white shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_6px_16px_-8px_rgba(0,0,0,0.8)]'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <span className={tab === t.id ? 'text-brand-400' : ''}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'history' ? (
        <div
          id="panel-history"
          role="tabpanel"
          className="min-h-0 flex-1 animate-fade-up overflow-y-auto p-4"
        >
          <RunHistory
            onOpen={() => {
              setTab('run')
            }}
          />
        </div>
      ) : tab === 'config' ? (
        <div
          id="panel-config"
          role="tabpanel"
          className="min-h-0 flex-1 animate-fade-up overflow-y-auto p-4"
        >
          <IssuesList />
          <ConfigPanel />
        </div>
      ) : (
        <div
          id="panel-run"
          role="tabpanel"
          className="flex min-h-0 flex-1 animate-fade-up flex-col gap-4 p-4"
        >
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
