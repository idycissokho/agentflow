import { useReactFlow } from '@xyflow/react'
import type { DragEvent } from 'react'

import { BLOCK_ORDER, BLOCKS, DRAG_MIME, type BlockType } from '@/lib/blocks'
import { BlockIcon } from '@/lib/icons'
import { useCanvasStore } from '@/store/canvasStore'

const GROUPS: { title: string; types: BlockType[] }[] = [
  { title: 'Flux', types: ['input', 'agent', 'output'] },
  { title: 'Outils', types: ['excel_tool', 'fs_tool'] },
]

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
    <div className="flex h-full flex-col gap-5">
      {GROUPS.map((group) => (
        <section key={group.title} className="space-y-1.5">
          <h2 className="af-title px-2">{group.title}</h2>
          <ul className="space-y-1">
            {group.types
              .filter((type) => BLOCK_ORDER.includes(type))
              .map((type) => {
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
                      className="group flex w-full cursor-grab items-center gap-3 rounded-md border border-transparent px-2 py-2 text-left transition hover:border-mist-200 hover:bg-mist-50 active:cursor-grabbing"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-leaf-200 bg-leaf-50 text-leaf-600 transition group-hover:border-leaf-500">
                        <BlockIcon type={type} size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium text-slate-900">
                          {info.label}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">
                          {info.description}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      <div className="mt-auto rounded-md border border-leaf-200 bg-leaf-50 p-3 text-[11px] leading-relaxed text-slate-700">
        <p className="mb-1 font-semibold text-leaf-700">Comment ça marche</p>
        Glissez les blocs sur le canevas. Reliez <b>Entrée → Agent → Sortie</b>, puis branchez les
        outils sur la poignée verte <b>outils</b> de l'agent. L'agent choisit seul l'ordre des
        appels.
      </div>
    </div>
  )
}
