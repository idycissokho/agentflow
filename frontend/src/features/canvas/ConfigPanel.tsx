import { BLOCKS } from '@/lib/blocks'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'

import { AgentForm, ExcelForm, FsForm, InputForm, OutputForm } from './forms/BlockForms'

/** Side panel: configuration form of the selected block. */
export function ConfigPanel() {
  const node = useCanvasStore((s) => s.nodes.find((n) => n.id === s.selectedNodeId))
  const removeNode = useCanvasStore((s) => s.removeNode)
  const issues = useIssuesStore((s) => (node ? s.byNode[node.id] : undefined))

  if (!node) {
    return (
      <p className="text-sm text-slate-500">Sélectionnez un bloc du canevas pour le configurer.</p>
    )
  }

  const info = BLOCKS[node.type]
  const form = (() => {
    switch (node.type) {
      case 'input':
        return <InputForm nodeId={node.id} data={node.data} />
      case 'agent':
        return <AgentForm nodeId={node.id} data={node.data} />
      case 'excel_tool':
        return <ExcelForm nodeId={node.id} data={node.data} />
      case 'fs_tool':
        return <FsForm nodeId={node.id} data={node.data} />
      case 'output':
        return <OutputForm nodeId={node.id} data={node.data} />
    }
  })()

  return (
    <section aria-label={`Configuration du bloc ${info.label}`} className="space-y-4">
      <header className="flex items-center gap-2">
        <span aria-hidden="true">{info.icon}</span>
        <h2 className="font-semibold">{info.label}</h2>
        <code className="ml-auto text-xs text-slate-400">{node.id}</code>
      </header>
      {issues && issues.length > 0 ? (
        <ul className="space-y-1 rounded-md bg-rose-50 p-2 text-xs text-rose-800">
          {issues.map((i) => (
            <li key={i.code}>
              <strong>{i.code}</strong> — {i.message}
            </li>
          ))}
        </ul>
      ) : null}
      <form
        key={node.id}
        onSubmit={(e) => {
          e.preventDefault()
        }}
        className="space-y-3"
      >
        {form}
      </form>
      <button
        type="button"
        onClick={() => {
          removeNode(node.id)
        }}
        className="text-sm text-rose-700 hover:underline"
      >
        Supprimer ce bloc
      </button>
    </section>
  )
}
