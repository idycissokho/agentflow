import { BLOCKS } from '@/lib/blocks'
import { BlockIcon, Icons } from '@/lib/icons'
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
      <div className="grid h-full place-items-center py-16 text-center">
        <div className="max-w-[16rem] animate-fade-up">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-400">
            <Icons.sliders size={22} />
          </div>
          <p className="text-sm text-slate-300">
            Sélectionnez un bloc du canevas pour le configurer.
          </p>
          <p className="mt-1 text-xs text-slate-500">Modèle, prompt, dossier racine, droits…</p>
        </div>
      </div>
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
    <section aria-label={`Configuration du bloc ${info.label}`} className="space-y-5">
      <header className="flex items-center gap-3">
        <span
          className="grid h-10 w-10 place-items-center rounded-xl"
          style={{
            color: info.accent,
            background: `color-mix(in oklab, ${info.accent} 14%, transparent)`,
            boxShadow: `0 0 0 1px color-mix(in oklab, ${info.accent} 35%, transparent), 0 8px 22px -8px ${info.accent}`,
          }}
        >
          <BlockIcon type={node.type} size={19} />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold text-slate-100">{info.label}</h2>
          <p className="text-xs text-slate-500">{info.description}</p>
        </div>
        <code className="ml-auto rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          {node.id}
        </code>
      </header>
      {issues && issues.length > 0 ? (
        <ul className="space-y-1 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-200">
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
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-rose-300/80 transition hover:bg-rose-500/10 hover:text-rose-200"
      >
        <Icons.trash size={15} />
        Supprimer ce bloc
      </button>
    </section>
  )
}
