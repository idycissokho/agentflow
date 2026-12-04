import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  type Edge,
  type IsValidConnection,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCallback, useEffect, useMemo, type DragEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { BLOCK_ORDER, BLOCKS, DRAG_MIME, type AppNode, type BlockType } from '@/lib/blocks'
import { isValidConnection } from '@/lib/connection'
import { Icons } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore } from '@/store/runStore'

import { RunTimeline } from '@/features/run/RunTimeline'

import { edgeTypes } from './edgeTypes'
import { edgeFlow } from './flows'
import { nodeTypes } from './nodes/nodeTypes'

function isBlockType(value: string): value is BlockType {
  return (BLOCK_ORDER as string[]).includes(value)
}

/** The React Flow canvas bound to the canvas store. */
export function Canvas() {
  const { screenToFlowPosition, fitView } = useReactFlow<AppNode, Edge>()
  const initialized = useNodesInitialized()
  const s = useCanvasStore(
    useShallow((st) => ({
      nodes: st.nodes,
      edges: st.edges,
      viewport: st.viewport,
      revision: st.revision,
      onNodesChange: st.onNodesChange,
      onEdgesChange: st.onEdgesChange,
      onConnect: st.onConnect,
      addNode: st.addNode,
      selectNode: st.selectNode,
      setViewport: st.setViewport,
    })),
  )

  // Frame a freshly loaded workflow once its nodes are measured (no saved viewport).
  // A short delay lets React Flow measure the real card sizes of the new mount first.
  const fitRequested = useCanvasStore((st) => st.fitRequested)
  const fitDone = useCanvasStore((st) => st.fitDone)
  useEffect(() => {
    if (!initialized || !fitRequested) return
    const timer = window.setTimeout(() => {
      void fitView({ padding: '48px', maxZoom: 1.05, duration: 450 })
      fitDone()
    }, 150)
    return () => {
      window.clearTimeout(timer)
    }
  }, [initialized, fitRequested, s.revision, fitView, fitDone])

  const issues = useIssuesStore((st) => st.issues)
  const run = useRunStore(
    useShallow((st) => ({ status: st.status, nodeStatus: st.nodeStatus, steps: st.steps })),
  )
  const edges = useMemo(() => {
    const faulty = new Set(issues.map((i) => i.edge_id).filter(Boolean))
    return s.edges.map((e) => ({
      ...e,
      type: 'flow',
      data: faulty.has(e.id) ? { flow: null, state: 'error' } : edgeFlow(e, s.nodes, run),
    }))
  }, [issues, run, s.edges, s.nodes])

  const checkConnection: IsValidConnection<Edge> = useCallback((connection) => {
    const { nodes, edges } = useCanvasStore.getState()
    return isValidConnection(connection, nodes, edges)
  }, [])

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault()
      const type = event.dataTransfer.getData(DRAG_MIME)
      if (!isBlockType(type)) return
      s.addNode(type, screenToFlowPosition({ x: event.clientX, y: event.clientY }))
    },
    [s, screenToFlowPosition],
  )

  return (
    <div className="relative h-full w-full" onDrop={onDrop} onDragOver={onDragOver}>
      <ReactFlow<AppNode, Edge>
        key={s.revision}
        nodes={s.nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={s.onNodesChange}
        onEdgesChange={s.onEdgesChange}
        onConnect={s.onConnect}
        isValidConnection={checkConnection}
        onNodeClick={(_, node) => {
          s.selectNode(node.id)
        }}
        onPaneClick={() => {
          s.selectNode(null)
        }}
        onMoveEnd={(_, viewport) => {
          s.setViewport(viewport)
        }}
        defaultViewport={s.viewport ?? undefined}
        fitView={s.viewport === null}
        fitViewOptions={{ padding: '48px', maxZoom: 1.05 }}
        deleteKeyCode={['Backspace', 'Delete']}
        defaultEdgeOptions={{ type: 'flow' }}
        aria-label="Canevas du workflow"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#c9d5cd" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeBorderRadius={10}
          nodeColor={(n) =>
            isBlockType(n.type ?? '') ? BLOCKS[n.type as BlockType].accent : '#475569'
          }
        />
      </ReactFlow>
      {s.nodes.length === 0 ? <EmptyState /> : null}
      <RunTimeline />
    </div>
  )
}

function EmptyState() {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-8">
      <div className="max-w-sm animate-fade-up rounded-lg border border-mist-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-md border border-leaf-200 bg-leaf-50 text-leaf-600">
          <Icons.plus size={20} />
        </div>
        <h2 className="text-base font-semibold text-slate-900">Dessinez votre agent</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Glissez les blocs de la palette, reliez <b>Entrée → Agent → Sortie</b>, puis branchez les
          outils sur la poignée <b className="text-leaf-700">outils</b>. Ou cliquez sur{' '}
          <b>Importer</b> pour charger <code className="font-mono text-xs">wf-notes.json</code>.
        </p>
      </div>
    </div>
  )
}
