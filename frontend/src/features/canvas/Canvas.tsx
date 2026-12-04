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
import { useCallback, useEffect, useMemo, type CSSProperties, type DragEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { BLOCK_ORDER, BLOCKS, DRAG_MIME, type AppNode, type BlockType } from '@/lib/blocks'
import { isValidConnection } from '@/lib/connection'
import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore } from '@/store/runStore'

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
  const nodeStatus = useRunStore((st) => st.nodeStatus)
  const edges = useMemo(() => {
    const faulty = new Set(issues.map((i) => i.edge_id).filter(Boolean))
    const accentOf = (id: string) => {
      const type = s.nodes.find((n) => n.id === id)?.type
      return type ? BLOCKS[type].accent : '#a6e33c'
    }
    return s.edges.map((e) => {
      if (faulty.has(e.id)) {
        return { ...e, animated: true, style: { stroke: '#f43f5e', strokeWidth: 2.5 } }
      }
      // Light the link between the agent and the block that is working right now.
      const live = nodeStatus[e.source] === 'running' || nodeStatus[e.target] === 'running'
      const done = nodeStatus[e.source] === 'done' && nodeStatus[e.target] === 'done'
      if (live) {
        return {
          ...e,
          animated: true,
          style: {
            stroke: accentOf(e.source),
            strokeWidth: 2.5,
            filter: `drop-shadow(0 0 6px ${accentOf(e.source)})`,
          },
        }
      }
      return done ? { ...e, style: { stroke: '#4b5a3a', strokeWidth: 2 } } : e
    })
  }, [issues, nodeStatus, s.edges, s.nodes])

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
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 50% 0%, rgba(118,185,0,0.10), transparent 70%), radial-gradient(40% 40% at 100% 100%, rgba(34,211,238,0.06), transparent 70%)',
        }}
        aria-hidden="true"
      />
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
        fitViewOptions={{ padding: '48px', maxZoom: 1.05 }}
        deleteKeyCode={['Backspace', 'Delete']}
        defaultEdgeOptions={{ type: 'smoothstep' }}
        className="dark"
        aria-label="Canevas du workflow"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} color="#2b3242" />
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
    </div>
  )
}

function EmptyState() {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-8">
      <div className="max-w-md animate-fade-up text-center">
        <div className="mx-auto mb-5 flex w-fit items-center gap-2">
          {BLOCK_ORDER.map((type, i) => (
            <span
              key={type}
              className="h-2.5 w-10 rounded-full"
              style={
                {
                  '--accent': BLOCKS[type].accent,
                  background: BLOCKS[type].accent,
                  opacity: 0.85,
                  animation: `glow 2s ease-in-out ${String(i * 0.2)}s infinite`,
                } as CSSProperties
              }
            />
          ))}
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-100">
          Dessinez votre agent
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Glissez les blocs de la palette, reliez{' '}
          <b className="text-slate-200">Entrée → Agent → Sortie</b>, puis branchez les outils sur la
          poignée <b className="text-violet-300">outils</b>. Ou importez{' '}
          <code className="font-mono text-brand-300">examples/wf-notes.json</code>.
        </p>
      </div>
    </div>
  )
}
