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
import { useNodeDecorations } from '@/store/selectors'

import { BaseNode, Flag, NodeRow } from './BaseNode'

export function InputNode({ id, data, selected }: NodeProps<InputFlowNode>) {
  const deco = useNodeDecorations(id)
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
          style={{ background: '#34d399' }}
          aria-label="Sortie de l'entrée"
        />
      }
    >
      <p className="line-clamp-2 italic text-slate-400">
        « {data.welcome_message || 'Message de l’utilisateur'} »
      </p>
    </BaseNode>
  )
}

export function AgentNode({ id, data, selected }: NodeProps<AgentFlowNode>) {
  const deco = useNodeDecorations(id)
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
            style={{ background: '#a6e33c' }}
            aria-label="Entrée de l'agent"
          />
          <Handle
            type="source"
            id={HANDLES.agentOut}
            position={Position.Right}
            style={{ background: '#a6e33c' }}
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
          <code className="font-mono text-slate-200">{data.model}</code>
        ) : (
          <span className="text-rose-400">aucun modèle</span>
        )}
      </NodeRow>
      <NodeRow label="Fournisseur">{data.provider ?? 'automatique'}</NodeRow>
      <div className="flex flex-wrap gap-1 pt-1">
        <span className="af-chip border-white/10 bg-white/[0.03] text-slate-400">
          T° {data.temperature}
        </span>
        <span className="af-chip border-white/10 bg-white/[0.03] text-slate-400">
          {data.max_iterations} itér.
        </span>
        <Flag on={data.memory} label="mémoire" />
      </div>
      <p className="pt-1.5 text-center text-[9px] font-semibold tracking-[0.25em] text-violet-300/80 uppercase">
        outils
      </p>
    </BaseNode>
  )
}

export function ExcelToolNode({ id, data, selected }: NodeProps<ExcelFlowNode>) {
  const deco = useNodeDecorations(id)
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
          style={{ background: '#22c55e' }}
          aria-label="Sortie de l'outil Excel"
        />
      }
    >
      <NodeRow label="Dossier">
        <code className="font-mono">{data.root}</code>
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
          style={{ background: '#f5b83d' }}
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
          style={{ background: '#22d3ee' }}
          aria-label="Entrée de la sortie"
        />
      }
    >
      <NodeRow label="Format">{data.format === 'markdown' ? 'Markdown' : 'Texte brut'}</NodeRow>
    </BaseNode>
  )
}
