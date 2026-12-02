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

import { BaseNode } from './BaseNode'

const handleClass = '!h-3 !w-3 !border-2 !border-white !bg-slate-500'

const yesNo = (value: boolean | undefined) => (value ? 'oui' : 'non')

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
          className={handleClass}
          aria-label="Sortie de l'entrée"
        />
      }
    >
      <p className="truncate">{data.welcome_message || 'Message utilisateur'}</p>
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
            className={handleClass}
            aria-label="Entrée de l'agent"
          />
          <Handle
            type="source"
            id={HANDLES.agentOut}
            position={Position.Right}
            className={handleClass}
            aria-label="Sortie de l'agent"
          />
          <Handle
            type="target"
            id={HANDLES.agentTools}
            position={Position.Bottom}
            className="!h-3 !w-10 !rounded-sm !border-2 !border-white !bg-violet-500"
            aria-label="Poignée tools de l'agent"
          />
        </>
      }
    >
      <p className="truncate font-medium text-slate-800">
        {data.model || <span className="text-rose-600">Aucun modèle</span>}
      </p>
      <p>
        T° {data.temperature} · {data.max_iterations} itérations max · mémoire {yesNo(data.memory)}
      </p>
      <p className="pt-1 text-center text-[10px] tracking-wide text-violet-600 uppercase">tools</p>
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
          className={handleClass}
          aria-label="Sortie de l'outil Excel"
        />
      }
    >
      <p>
        Dossier : <code>{data.root}</code>
      </p>
      <p>
        Lecture {yesNo(data.allow_read)} · écriture {yesNo(data.allow_write)}
      </p>
      <p>Validation humaine : {yesNo(data.human_review)}</p>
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
          className={handleClass}
          aria-label="Sortie de l'outil Fichiers"
        />
      }
    >
      <p>
        Dossier : <code>{data.root}</code>
      </p>
      <p className="truncate">Extensions : {(data.extensions ?? []).join(' ') || 'aucune'}</p>
      <p>
        Écriture {yesNo(data.allow_write)} · suppression {yesNo(data.allow_delete)}
      </p>
      <p>Validation humaine : {yesNo(data.human_review)}</p>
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
          className={handleClass}
          aria-label="Entrée de la sortie"
        />
      }
    >
      <p>Format : {data.format}</p>
    </BaseNode>
  )
}
