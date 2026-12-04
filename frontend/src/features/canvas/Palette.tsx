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
        <section key={group.title} className="space-y-2">
          <h2 className="af-title px-1">{group.title}</h2>
          <ul className="space-y-2">
            {group.types
              .filter((type) => BLOCK_ORDER.includes(type))
              .map((type, index) => {
                const info = BLOCKS[type]
                return (
                  <li
                    key={type}
                    className="animate-fade-up"
                    style={{ animationDelay: `${String(index * 60)}ms` }}
                  >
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
                      className="group relative flex w-full cursor-grab items-center gap-3 overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left transition hover:-translate-y-0.5 hover:border-white/15 hover:bg-white/[0.05] active:cursor-grabbing"
                    >
                      <span
                        className="pointer-events-none absolute -left-6 h-16 w-16 rounded-full opacity-0 blur-2xl transition group-hover:opacity-60"
                        style={{ background: info.accent }}
                        aria-hidden="true"
                      />
                      <span
                        className="relative grid h-9 w-9 shrink-0 place-items-center rounded-lg transition group-hover:scale-105"
                        style={{
                          color: info.accent,
                          background: `color-mix(in oklab, ${info.accent} 13%, transparent)`,
                          boxShadow: `0 0 0 1px color-mix(in oklab, ${info.accent} 30%, transparent)`,
                        }}
                      >
                        <BlockIcon type={type} size={17} />
                      </span>
                      <span className="relative min-w-0">
                        <span className="block text-[13px] font-medium text-slate-100">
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
      <div className="af-card mt-auto space-y-2 p-3 text-[11px] leading-relaxed text-slate-400">
        <p className="font-medium text-slate-200">Comment ça marche</p>
        <p>
          Reliez <b className="text-slate-200">Entrée → Agent → Sortie</b>, puis branchez les outils
          sur la poignée <b className="text-violet-300">outils</b> de l'agent. L'agent choisit seul
          l'ordre des appels.
        </p>
      </div>
    </div>
  )
}
