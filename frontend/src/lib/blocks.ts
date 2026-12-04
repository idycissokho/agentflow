/**
 * Block catalog: canvas node types, labels and default configurations.
 * Defaults mirror the back-end Pydantic models (domain/workflow.py).
 */
import type { Edge, Node } from '@xyflow/react'

import type { Schemas } from '@/api/client'

export type InputData = Schemas['InputConfig']
export type AgentData = Schemas['AgentConfig']
export type ExcelData = Schemas['ExcelConfig']
export type FsData = Schemas['FsConfig']
export type OutputData = Schemas['OutputConfig']

export type InputFlowNode = Node<InputData, 'input'>
export type AgentFlowNode = Node<AgentData, 'agent'>
export type ExcelFlowNode = Node<ExcelData, 'excel_tool'>
export type FsFlowNode = Node<FsData, 'fs_tool'>
export type OutputFlowNode = Node<OutputData, 'output'>

export type AppNode = InputFlowNode | AgentFlowNode | ExcelFlowNode | FsFlowNode | OutputFlowNode
export type AppEdge = Edge
export type BlockType = AppNode['type']

export interface BlockData {
  input: InputData
  agent: AgentData
  excel_tool: ExcelData
  fs_tool: FsData
  output: OutputData
}

export interface BlockInfo {
  label: string
  description: string
  /** Accent colour of the block (node glow, icon tile, palette). */
  accent: string
  idPrefix: string
  isTool: boolean
}

export const BLOCKS: Record<BlockType, BlockInfo> = {
  input: {
    label: 'Entrée',
    description: "Message de l'utilisateur",
    accent: '#1fa155',
    idPrefix: 'in',
    isTool: false,
  },
  agent: {
    label: 'Agent',
    description: 'Modèle, prompt, limites',
    accent: '#1fa155',
    idPrefix: 'agent',
    isTool: false,
  },
  excel_tool: {
    label: 'Tool01 · Excel',
    description: 'Lire et écrire des classeurs',
    accent: '#1fa155',
    idPrefix: 'excel',
    isTool: true,
  },
  fs_tool: {
    label: 'Tool02 · Fichiers',
    description: 'Lister, lire, ranger des fichiers',
    accent: '#1fa155',
    idPrefix: 'fs',
    isTool: true,
  },
  output: {
    label: 'Sortie',
    description: "Réponse finale de l'agent",
    accent: '#1fa155',
    idPrefix: 'out',
    isTool: false,
  },
}

export const BLOCK_ORDER: BlockType[] = ['input', 'agent', 'excel_tool', 'fs_tool', 'output']

export function defaultData<T extends BlockType>(type: T): BlockData[T] {
  const defaults: BlockData = {
    input: { welcome_message: '' },
    agent: {
      provider: null,
      model: '',
      temperature: 0,
      system_prompt: '',
      max_iterations: 10,
      memory: true,
    },
    excel_tool: { root: 'data', allow_read: true, allow_write: false, human_review: true },
    fs_tool: {
      root: '.',
      extensions: ['.xlsx', '.csv', '.txt'],
      allow_write: false,
      allow_delete: false,
      human_review: true,
    },
    output: { format: 'markdown' },
  }
  return structuredClone(defaults[type])
}

export function isToolType(type: string | undefined): boolean {
  return type === 'excel_tool' || type === 'fs_tool'
}

/** A readable, unique node id: `excel`, then `excel-2`, `excel-3`… */
export function nextNodeId(type: BlockType, existing: Iterable<string>): string {
  const taken = new Set(existing)
  const prefix = BLOCKS[type].idPrefix
  if (!taken.has(prefix)) return prefix
  let n = 2
  while (taken.has(`${prefix}-${n}`)) n += 1
  return `${prefix}-${n}`
}

/** MIME type used to drag a block from the palette onto the canvas. */
export const DRAG_MIME = 'application/agentflow-block'

/** Handles of each block (ids shared with the back-end validation rules). */
export const HANDLES = {
  agentIn: 'in',
  agentOut: 'out',
  agentTools: 'tools',
  out: 'out',
  in: 'in',
} as const
