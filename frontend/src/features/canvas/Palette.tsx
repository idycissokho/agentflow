import { useReactFlow } from '@xyflow/react'
import type { DragEvent } from 'react'

import { BLOCK_ORDER, BLOCKS, DRAG_MIME, type BlockType } from '@/lib/blocks'
import { useCanvasStore } from '@/store/canvasStore'

/** Blocks to drag onto the canvas (or click / Enter to add them near the center). */
export function Palette() {
  const { screenToFlowPosition } = useReactFlow()
  const addNode = useCanvasStore((s) => s.addNode)
  const count = useCanvasStore((s) => s.nodes.length)

  const onDragStart = (event: DragEvent, type: BlockType) => {
    event.dataTransfer.setData(DRAG_MIME, type)
    event.dataTransfer.effectAllowed = 'move'
  }

  const addAtCenter = (type: BlockType) => {
    const center = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 })
    const offset = (count % 6) * 24
    addNode(type, { x: center.x + offset, y: center.y + offset })
  }

  return (
    <div className="space-y-2">
      <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Blocs</h2>
      <ul className="space-y-2">
        {BLOCK_ORDER.map((type) => {
          const info = BLOCKS[type]
          return (
            <li key={type}>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  onDragStart(e, type)
                }}
                onClick={() => {
                  addAtCenter(type)
                }}
                aria-label={`Ajouter le bloc ${info.label}`}
                className="flex w-full cursor-grab items-start gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-left shadow-sm hover:border-indigo-400 focus:ring-2 focus:ring-indigo-400 focus:outline-none active:cursor-grabbing"
              >
                <span aria-hidden="true">{info.icon}</span>
                <span>
                  <span className="block text-sm font-medium">{info.label}</span>
                  <span className="block text-xs text-slate-500">{info.description}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="pt-2 text-xs text-slate-500">
        Glissez un bloc sur le canevas, puis reliez Entrée → Agent → Sortie et branchez les outils
        sur la poignée <span className="font-semibold text-violet-600">tools</span> de l'agent.
      </p>
    </div>
  )
}
