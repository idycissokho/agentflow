/** Canvas state (Zustand): nodes, edges, selection, workflow identity and save state. */
import {
  addEdge,
  type Connection,
  type EdgeChange,
  type EdgeChangeset,
  type NodeChange,
  type NodeChangeset,
  type Viewport,
  type XYPosition,
} from '@xyflow/react'
import { create } from 'zustand'

import type { Workflow } from '@/api/client'
import {
  defaultData,
  nextNodeId,
  type AppEdge,
  type AppNode,
  type BlockData,
  type BlockType,
} from '@/lib/blocks'
import { isValidConnection } from '@/lib/connection'
import { fromWorkflow, newWorkflowId, toWorkflow } from '@/lib/workflowIO'

export interface CanvasState {
  workflowId: string
  name: string
  /** Server version (ETag); `null` while the workflow has never been saved. */
  version: number | null
  nodes: AppNode[]
  edges: AppEdge[]
  viewport: Viewport | null
  selectedNodeId: string | null
  dirty: boolean
  /** Incremented on load/reset: remounts React Flow to restore the viewport. */
  revision: number
  /** Set when a workflow without saved viewport is loaded: the canvas frames it once. */
  fitRequested: boolean

  onNodesChange: (changes: NodeChangeset<AppNode>) => void
  onEdgesChange: (changes: EdgeChangeset<AppEdge>) => void
  onConnect: (connection: Connection) => void
  addNode: (type: BlockType, position: XYPosition) => string
  updateNodeData: <T extends BlockType>(id: string, data: Partial<BlockData[T]>) => void
  removeNode: (id: string) => void
  selectNode: (id: string | null) => void
  setName: (name: string) => void
  setViewport: (viewport: Viewport) => void
  load: (workflow: Workflow, version: number | null) => void
  reset: () => void
  markSaved: (version: number | null) => void
  fitDone: () => void
  toWorkflow: () => Workflow
}

const blank = () => ({
  workflowId: newWorkflowId(),
  name: 'Nouveau workflow',
  version: null,
  nodes: [] as AppNode[],
  edges: [] as AppEdge[],
  viewport: null,
  selectedNodeId: null,
  dirty: false,
})

/** Changes that only move the view or the selection do not make the workflow dirty. */
const isCosmetic = (change: NodeChange<AppNode> | EdgeChange<AppEdge>) =>
  change.type === 'select' || change.type === 'dimensions'

export const useCanvasStore = create<CanvasState>()((set, get) => ({
  ...blank(),
  revision: 0,
  fitRequested: true,

  onNodesChange: (changes) => {
    const list = changes.toArray()
    set((s) => ({
      nodes: changes.applyTo(s.nodes),
      dirty: s.dirty || list.some((c) => !isCosmetic(c)),
      selectedNodeId: list.some((c) => c.type === 'remove' && c.id === s.selectedNodeId)
        ? null
        : s.selectedNodeId,
    }))
  },

  onEdgesChange: (changes) => {
    set((s) => ({
      edges: changes.applyTo(s.edges),
      dirty: s.dirty || changes.toArray().some((c) => !isCosmetic(c)),
    }))
  },

  onConnect: (connection) => {
    const { nodes, edges } = get()
    if (!isValidConnection(connection, nodes, edges)) return
    const id = `e-${connection.source}-${connection.target}-${connection.targetHandle ?? 'in'}`
    set({ edges: addEdge({ ...connection, id }, edges), dirty: true })
  },

  addNode: (type, position) => {
    const id = nextNodeId(
      type,
      get().nodes.map((n) => n.id),
    )
    const node = { id, type, position, data: defaultData(type) } as AppNode
    set((s) => ({ nodes: [...s.nodes, node], selectedNodeId: id, dirty: true }))
    return id
  },

  updateNodeData: (id, data) => {
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id ? ({ ...n, data: { ...n.data, ...data } } as AppNode) : n,
      ),
      dirty: true,
    }))
  },

  removeNode: (id) => {
    set((s) => ({
      nodes: s.nodes.filter((n) => n.id !== id),
      edges: s.edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
      dirty: true,
    }))
  },

  selectNode: (id) => {
    set({ selectedNodeId: id })
  },

  setName: (name) => {
    set({ name, dirty: true })
  },

  setViewport: (viewport) => {
    set({ viewport })
  },

  load: (workflow, version) => {
    const { meta, nodes, edges, viewport } = fromWorkflow(workflow)
    set((s) => ({
      workflowId: meta.id,
      name: meta.name,
      version,
      nodes,
      edges,
      viewport,
      selectedNodeId: null,
      dirty: false,
      revision: s.revision + 1,
      fitRequested: viewport === null,
    }))
  },

  reset: () => {
    set((s) => ({ ...blank(), revision: s.revision + 1, fitRequested: true }))
  },

  fitDone: () => {
    set({ fitRequested: false })
  },

  markSaved: (version) => {
    set({ version, dirty: false })
  },

  toWorkflow: () => {
    const s = get()
    return toWorkflow({ id: s.workflowId, name: s.name }, s.nodes, s.edges, s.viewport)
  },
}))
