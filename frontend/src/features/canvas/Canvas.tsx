import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Edge,
  type IsValidConnection,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCallback, useMemo, type DragEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { BLOCK_ORDER, DRAG_MIME, type AppNode, type BlockType } from '@/lib/blocks'
import { isValidConnection } from '@/lib/connection'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'

import { nodeTypes } from './nodes/nodeTypes'

function isBlockType(value: string): value is BlockType {
  return (BLOCK_ORDER as string[]).includes(value)
}

/** The React Flow canvas bound to the canvas store. */
export function Canvas() {
  const { screenToFlowPosition } = useReactFlow<AppNode, Edge>()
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

  const issues = useIssuesStore((st) => st.issues)
  const edges = useMemo(() => {
    const faulty = new Set(issues.map((i) => i.edge_id).filter(Boolean))
    return faulty.size === 0
      ? s.edges
      : s.edges.map((e) =>
          faulty.has(e.id)
            ? { ...e, animated: true, style: { stroke: '#e11d48', strokeWidth: 2 } }
            : e,
        )
  }, [issues, s.edges])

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
    <div className="h-full w-full" onDrop={onDrop} onDragOver={onDragOver}>
      <ReactFlow<AppNode, Edge>
        key={s.revision}
        nodes={s.nodes}
        edges={edges}
        nodeTypes={nodeTypes}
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
        fitViewOptions={{ padding: 0.2, maxZoom: 1.2 }}
        deleteKeyCode={['Backspace', 'Delete']}
        defaultEdgeOptions={{ type: 'smoothstep' }}
        aria-label="Canevas du workflow"
      >
        <Background gap={16} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  )
}
