/** The five custom canvas nodes (one component per block type). */
import { Handle, Position, type NodeProps } from '@xyflow/react'

import {
  HANDLES,
  type AgentFlowNode,
  type ExcelFlowNode,
  type FsFlowNode,
  type InputFlowNode,
  type OutputFlowNode,
} from '@/lib/blocks'
import { useServerConfig, useWorkbooks } from '@/api/queries'
import { useRunStore } from '@/store/runStore'
import { useNodeDecorations } from '@/store/selectors'

import { BaseNode, Flag, NodeRow } from './BaseNode'

export function InputNode({ id, data, selected }: NodeProps<InputFlowNode>) {
  const decorations = useNodeDecorations(id)
  // The entry block "fires" when a message leaves, then stays done for the run.
  const runStatus = useRunStore((s) => s.status)
  const deco = {
    ...decorations,
    status:
      runStatus === 'starting'
        ? ('running' as const)
        : runStatus === 'idle'
          ? decorations.status
          : ('done' as const),
  }
  return (
    <BaseNode
      type="input"
      id={id}
      selected={selected}
      {...deco}
      handles={
        <Handle
          type="source"
          id={HANDLES.out}
          position={Position.Right}
          aria-label="Sortie de l'entrée"
        />
      }
    >
      <p className="line-clamp-2 text-slate-600 italic">
        « {data.welcome_message || 'Message de l’utilisateur'} »
      </p>
    </BaseNode>
  )
}

export function AgentNode({ id, data, selected }: NodeProps<AgentFlowNode>) {
  const deco = useNodeDecorations(id)
  const server = useServerConfig().data
  const serverModel = server?.llm_model
  const serverProvider = server?.llm_provider
  return (
    <BaseNode
      type="agent"
      id={id}
      selected={selected}
      {...deco}
      handles={
        <>
          <Handle
            type="target"
            id={HANDLES.agentIn}
            position={Position.Left}
            aria-label="Entrée de l'agent"
          />
          <Handle
            type="source"
            id={HANDLES.agentOut}
            position={Position.Right}
            aria-label="Sortie de l'agent"
          />
          <Handle
            type="target"
            id={HANDLES.agentTools}
            position={Position.Bottom}
            className="af-handle-tools"
            aria-label="Poignée tools de l'agent"
          />
        </>
      }
    >
      <NodeRow label="Modèle">
        {data.model ? (
          <code className="font-mono">{data.model}</code>
        ) : serverModel ? (
          <span title="Modèle du serveur (LLM_MODEL)">
            <code className="font-mono">{serverModel}</code>{' '}
            <span className="font-normal text-leaf-600">auto</span>
          </span>
        ) : (
          <span className="text-rose-600">à définir</span>
        )}
      </NodeRow>
      <NodeRow label="Fournisseur">
        {data.provider ?? (
          <>
            {serverProvider ?? '…'} <span className="font-normal text-leaf-600">auto</span>
          </>
        )}
      </NodeRow>
      <div className="flex flex-wrap gap-1 pt-1">
        <span className="af-chip border-mist-200 bg-white text-slate-600">
          température {data.temperature}
        </span>
        <span className="af-chip border-mist-200 bg-white text-slate-600">
          {data.max_iterations} itérations max
        </span>
        <Flag on={data.memory} label="mémoire" />
      </div>
      <p className="pt-1.5 text-center text-[9px] font-semibold tracking-[0.2em] text-leaf-600 uppercase">
        outils
      </p>
    </BaseNode>
  )
}

export function ExcelToolNode({ id, data, selected }: NodeProps<ExcelFlowNode>) {
  const deco = useNodeDecorations(id)
  const books = useWorkbooks(data.root).data?.classeurs ?? []
  return (
    <BaseNode
      type="excel_tool"
      id={id}
      selected={selected}
      {...deco}
      handles={
        <Handle
          type="source"
          id={HANDLES.out}
          position={Position.Top}
          aria-label="Sortie de l'outil Excel"
        />
      }
    >
      <NodeRow label="Dossier">
        <code className="font-mono">{data.root}</code>
      </NodeRow>
      <NodeRow label="Classeurs">
        <span title={books.map((b) => b.nom).join('\n')}>
          {books.length === 0
            ? 'aucun'
            : books.length === 1
              ? books[0]?.nom
              : `${books[0]?.nom ?? ''} +${String(books.length - 1)}`}
        </span>
      </NodeRow>
      <div className="flex flex-wrap gap-1 pt-1">
        <Flag on={data.allow_read} label="lecture" />
        <Flag on={data.allow_write} label="écriture" />
        <Flag on={data.human_review} label="validation" />
      </div>
    </BaseNode>
  )
}

export function FsToolNode({ id, data, selected }: NodeProps<FsFlowNode>) {
  const deco = useNodeDecorations(id)
  return (
    <BaseNode
      type="fs_tool"
      id={id}
      selected={selected}
      {...deco}
      handles={
        <Handle
          type="source"
          id={HANDLES.out}
          position={Position.Top}
          aria-label="Sortie de l'outil Fichiers"
        />
      }
    >
      <NodeRow label="Dossier">
        <code className="font-mono">{data.root}</code>
      </NodeRow>
      <NodeRow label="Extensions">{(data.extensions ?? []).join(' ') || 'aucune'}</NodeRow>
      <div className="flex flex-wrap gap-1 pt-1">
        <Flag on={data.allow_write} label="écriture" />
        <Flag on={data.allow_delete} label="suppression" />
        <Flag on={data.human_review} label="validation" />
      </div>
    </BaseNode>
  )
}

export function OutputNode({ id, data, selected }: NodeProps<OutputFlowNode>) {
  const deco = useNodeDecorations(id)
  return (
    <BaseNode
      type="output"
      id={id}
      selected={selected}
      {...deco}
      handles={
        <Handle
          type="target"
          id={HANDLES.in}
          position={Position.Left}
          aria-label="Entrée de la sortie"
        />
      }
    >
      <NodeRow label="Format">{data.format === 'markdown' ? 'Markdown' : 'Texte brut'}</NodeRow>
    </BaseNode>
  )
}
